import { Injectable, Inject, PLATFORM_ID, inject, signal, computed, effect } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { catchError, map, Observable, of, tap, throwError, interval } from 'rxjs';
import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { environment } from '../../../environments/environment';
import { ApiResult } from './generic-api';
import { jwtDecode } from 'jwt-decode';
import { Router } from '@angular/router';

// --- AUTH-SPECIFIC DTOs ---
export interface RegisterUserDto {
  name: string;
}

export interface UserDetails {
  id?: string;
  name: string;
  email: string;
  exp: number;
  roles: string[];
}

export interface LoginUserDto {
  userName: string;
  password: string;
  /** The emailed code, sent on the second step when a login from a new device needs verifying. */
  deviceVerificationCode?: string;
}

/** One signed-in device, from GET Auth/sessions. */
export interface SessionDto {
  sessionId: string;
  device: string;
  ipAddress?: string | null;
  signedInUtc: string;
  lastActiveUtc: string;
  isCurrent: boolean;
}

export interface LoginResponseDto {
  accessToken: string;
  refreshToken?: string;
  userName: string;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface VerifyOtpDto {
  email: string;
  otp: string;
}

export interface ResetPasswordDto {
  email: string;
  otp: string;
  newPassword: string;
}

/** Sent on the cookie-based endpoints (refresh/logout); the API's CSRF guard requires it. */
/**
 * A random id for this install, kept in localStorage and sent with sign-in calls. The server also sets its own device
 * cookie, but iOS Safari and home-screen apps often drop cross-site cookies, which made every sign-in look like a new
 * device (duplicates in Signed-in Devices). This id lets the server recognise the same install without the cookie.
 */
function installId(): string {
  const KEY = 'finplanner_install_id';
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && /^[0-9a-f]{32}$/.test(existing)) return existing;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return '';
  }
}
function deviceHeaders(): Record<string, string> {
  const id = installId();
  return id ? { 'X-Device-Id': id } : {};
}
const CSRF_HEADERS = { 'X-Requested-With': 'XMLHttpRequest' };

const REFRESH_TOKEN_KEY = 'finplanner_refresh_token';

function getStoredRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredRefreshToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(REFRESH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {}
}

@Injectable({
  providedIn: 'root'
})
export class Auth {
  private apiBaseUrl = environment.apiBaseUrl;
  private isBrowser: boolean;
  private router = inject(Router);
  private http = inject(HttpClient);

  // --- STATE WITH SIGNALS ---
  private _accessToken = signal<string | null>(null);
  private _currentUserDetails = signal<UserDetails | null>(null);

  // Public readonly signals
  public accessToken = this._accessToken.asReadonly();
  public currentUserDetails = this._currentUserDetails.asReadonly();

  public currentUser = computed(() => this._currentUserDetails()?.name ?? null);
  public currentUserEmail = computed(() => this._currentUserDetails()?.email ?? null);
  public isLoggedIn = computed(() => environment.lifeOs ? !!this._currentUserDetails() : !!this._accessToken());
  public isAdmin = computed(() => this._currentUserDetails()?.roles?.includes('Admin') ?? false);

  // Session Expiry Timer
  private _now = toSignal(interval(1000).pipe(map(() => Math.floor(Date.now() / 1000))), { initialValue: Math.floor(Date.now() / 1000) });

  public sessionExpiresIn = computed(() => {
    const details = this._currentUserDetails();
    if (!details || !details.exp) return 'N/A';

    const now = this._now();
    const secondsLeft = details.exp - now;

    if (secondsLeft <= 0) return 'Expired';

    const minutes = Math.floor(secondsLeft / 60);
    const seconds = secondsLeft % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  });

  private refreshTimer: any;
  private isLoggingOut = false;

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {
    this.isBrowser = isPlatformBrowser(this.platformId);
  }

  private buildUrl(...segments: string[]): string {
    const fullPath = [this.apiBaseUrl.replace(/\/+$/g, ''), ...segments.map(segment => segment.replace(/^\/+|\/+$/g, ''))]
      .join('/');
    return fullPath;
  }

  // --- PRIVATE HELPERS ---

  private storeTokens(accessToken: string, refreshToken?: string): void {
    this.isLoggingOut = false;

    if (!accessToken) {
      return;
    }

    if (typeof window !== 'undefined') {
      (window as any).__AUTH_TOKEN__ = accessToken;
    }

    if (refreshToken) {
      setStoredRefreshToken(refreshToken);
    }

    this._accessToken.set(accessToken);
    this.decodeAndSetUser(accessToken);
    this.startSilentRefresh();
  }

  private clearTokens(): void {
    if (typeof window !== 'undefined') {
      delete (window as any).__AUTH_TOKEN__;
    }
    setStoredRefreshToken(null);
    this._accessToken.set(null);
    this._currentUserDetails.set(null);
    this.stopSilentRefresh();
  }

  private decodeAndSetUser(token: string): void {
    try {
      const decodedToken: any = jwtDecode(token);
      // Extract roles: JWT role claim can be a string or array
      const roleClaim = decodedToken['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
      const roles: string[] = Array.isArray(roleClaim) ? roleClaim : (roleClaim ? [roleClaim] : []);
      const userId = decodedToken['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] || decodedToken.nameid || decodedToken.sub;
      const userDetails: UserDetails = {
        id: userId,
        name: decodedToken.sub,
        email: decodedToken.email,
        exp: decodedToken.exp,
        roles
      };
      this._currentUserDetails.set(userDetails);
    } catch (e) {
      this.clearTokens();
    }
  }
  public cleanSession(): void {
    this.clearTokens();
  }

  // --- SILENT REFRESH LOGIC ---

  private startSilentRefresh() {
    this.stopSilentRefresh(); // clear any existing

    const details = this._currentUserDetails();
    if (!details || !details.exp) return;

    const expiresAt = details.exp * 1000;
    const now = Date.now();
    // Refresh 1 minute before expiry, or immediately if close
    const timeUntilExpiry = expiresAt - now;
    const refreshTime = timeUntilExpiry - (60 * 1000); // 1 minute before

    // If token is already expired or expires in < 1 min, refresh immediately (next tick) or soon
    const delay = Math.max(0, refreshTime);

    this.refreshTimer = setTimeout(() => {
      this.refreshToken().subscribe();
    }, delay);
  }

  private stopSilentRefresh() {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  // --- PUBLIC API ---

  /**
   * Restores the user session from HttpOnly cookie on application startup.
   * @returns An Observable that emits true if session is restored, false otherwise.
   */
  public restoreSession(): Observable<boolean> {
    if (!this.isBrowser) return of(false);
    if (environment.lifeOs) {
      return this.http.get<UserDetails>(environment.ssoSessionPath, { withCredentials: true }).pipe(
        map(user => {
          this._currentUserDetails.set(user);
          return true;
        }),
        catchError(() => of(false))
      );
    }

    return this.refreshToken(false).pipe(
      catchError(() => of(false))
    );
  }

  /**
   * Initiates registration — sends OTP to user's email.
   * @param userData The user registration DTO.
   * @returns An Observable containing the API result.
   */
  register(userData: RegisterUserDto): Observable<ApiResult<string>> {
    this.isLoggingOut = false;
    return this.http.post<ApiResult<string>>(this.buildUrl('Auth', 'register'), userData);
  }

  /**
   * Completes registration by verifying the OTP.
   * @param dto The verify registration DTO (email + otp).
   * @returns An Observable containing the API result.
   */
  verifyRegistration(dto: { email: string; otp: string }): Observable<ApiResult<string>> {
    return this.http.post<ApiResult<string>>(this.buildUrl('Auth', 'verify-registration'), dto);
  }

  checkEmail(email: string): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'check-email'), { email });
  }

  checkUsername(username: string): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'check-username'), { username });
  }

  /**
   * Authenticates a user.
   * @param credentials The user login DTO.
   * @returns An Observable containing the login response with tokens.
   */
  login(credentials: LoginUserDto): Observable<ApiResult<LoginResponseDto>> {
    this.isLoggingOut = false;
    return this.http.post<ApiResult<LoginResponseDto>>(
      this.buildUrl('Auth', 'login'),
      credentials,
      { withCredentials: true, headers: deviceHeaders() }
    ).pipe(
      tap(response => {
        if (response.isSuccess && response.value) {
          this.storeTokens(response.value.accessToken, response.value.refreshToken);
        }
      })
    );
  }

  // --- SIGNED-IN DEVICES ---

  getSessions(): Observable<ApiResult<SessionDto[]>> {
    return this.http.get<ApiResult<SessionDto[]>>(this.buildUrl('Auth', 'sessions'));
  }

  revokeSession(sessionId: string): Observable<ApiResult<boolean>> {
    return this.http.delete<ApiResult<boolean>>(this.buildUrl('Auth', 'sessions', sessionId));
  }

  /** Signs out every device except this one. */
  revokeOtherSessions(): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'sessions', 'revoke-others'), {});
  }

  changePassword(dto: ChangePasswordDto): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'change-password'), dto);
  }

  forgotPassword(dto: ForgotPasswordDto): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'forgot-password'), dto);
  }

  verifyOtp(dto: VerifyOtpDto): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'verify-otp'), dto);
  }

  resetPassword(dto: ResetPasswordDto): Observable<ApiResult<boolean>> {
    return this.http.post<ApiResult<boolean>>(this.buildUrl('Auth', 'reset-password'), dto);
  }

  /**
   * Refreshes the access token using the HttpOnly cookie.
   * @param triggerLogout Whether to trigger logout on failure (defaults to true for in-flight 401s, false for silent startup restore)
   * @returns An Observable that emits true if refresh was successful, false otherwise.
   */
  refreshToken(triggerLogout: boolean = true): Observable<boolean> {
    const storedToken = getStoredRefreshToken();
    return this.http.post<ApiResult<LoginResponseDto>>(
      this.buildUrl('Auth', 'refresh'),
      { refreshToken: storedToken || undefined },
      { withCredentials: true, headers: { ...CSRF_HEADERS, ...deviceHeaders() } }
    ).pipe(
      map(response => {
        if (response.isSuccess && response.value) {
          this.storeTokens(response.value.accessToken, response.value.refreshToken);
          return true;
        }
        if (triggerLogout) {
          // The server already said this session is dead. Do NOT call /logout: another tab may have
          // just rotated the cookie, and a server logout would sign that healthy session out too.
          this.logout('Session Expired', false);
        }
        return false;
      }),
      catchError((err: unknown) => {
        // A network error / server outage is not "your session ended". Keep the user signed in and
        // let the next request retry; only a definite 401/403 means the session is gone.
        const status = (err as { status?: number })?.status ?? 0;
        if (triggerLogout && (status === 401 || status === 403)) {
          this.logout('Session Expired', false);
        }
        return of(false);
      })
    );
  }

  /**
   * Logs out the current user, clears tokens and cookies, and redirects to login.
   * @param reason Optional reason for logout to display on login page.
   */
  logout(reason?: string, callServer: boolean = true): void {
    if (this.isLoggingOut) return; // Debounce
    this.isLoggingOut = true;

    if (environment.lifeOs) {
      const loginRedirect = `${environment.ssoLoginPath}?` + new URLSearchParams({ returnUrl: environment.defaultReturnUrl });
      if (!callServer) {
        this.clearTokens();
        window.location.assign(loginRedirect);
        return;
      }
      this.http.post<{ redirectUrl?: string }>(environment.ssoLogoutPath, {}, { withCredentials: true }).subscribe({
        next: res => {
          this.clearTokens();
          window.location.assign(res?.redirectUrl || loginRedirect);
        },
        error: () => { this.isLoggingOut = false; }
      });
      return;
    }

    // Call backend to clear cookie and revoke session (skipped when the server already ended it)
    if (callServer) {
      const storedToken = getStoredRefreshToken();
      this.http.post(this.buildUrl('Auth', 'logout'), { refreshToken: storedToken || undefined }, { withCredentials: true, headers: CSRF_HEADERS }).pipe(
        catchError(() => of(null))
      ).subscribe();
    }

    this.clearTokens();
    this.router.navigate(['/login'], {
      queryParams: reason ? { reason } : undefined
    }).then(() => {
      // In-memory singletons (accounts, dashboard, drafts ...) belong to the user who just left.
      // A full reload guarantees the next person on this device never sees them.
      if (typeof window !== 'undefined' && typeof location !== 'undefined' && !(globalThis as any).__karma__) {
        window.location.reload();
      }
    });
  }
}
