import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResult } from './generic-api';

export interface SecurityStatus {
  hasPasscode: boolean;
  twoFactorEnabled: boolean;
  lastSeenReleaseId?: number | null;
  securityPromptDismissed?: boolean;
}

@Injectable({ providedIn: 'root' })
export class StepUpService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  private token = signal<string | null>(null);
  private expiresAt = 0;
  private pendingResolve: ((token: string | null) => void) | null = null;

  readonly dialogOpen = signal(false);
  readonly status = signal<SecurityStatus>({ hasPasscode: false, twoFactorEnabled: false, lastSeenReleaseId: null, securityPromptDismissed: false });
  readonly verifying = signal(false);
  readonly errorMessage = signal<string | null>(null);
  private statusLoaded = false;
  private inflightStatus: Promise<SecurityStatus> | null = null;

  async getStatus(force = false): Promise<SecurityStatus> {
    if (!force && this.statusLoaded) {
      return this.status();
    }
    if (!force && this.inflightStatus) {
      return this.inflightStatus;
    }
    this.inflightStatus = (async () => {
      try {
        const res = await firstValueFrom(this.http.get<ApiResult<SecurityStatus>>(`${this.base}/Auth/security-status`));
        if (res.isSuccess && res.value) {
          this.status.set(res.value);
          this.statusLoaded = true;
          return res.value;
        }
      } catch { /* fallback */ }
      finally {
        this.inflightStatus = null;
      }
      return this.status();
    })();
    return this.inflightStatus;
  }

  async markReleaseSeen(releaseId: number): Promise<void> {
    if (releaseId <= 0) return;
    this.status.update(s => ({ ...s, lastSeenReleaseId: Math.max(s.lastSeenReleaseId ?? 0, releaseId) }));
    try {
      await firstValueFrom(this.http.post<ApiResult<boolean>>(`${this.base}/Auth/seen-release`, { releaseId }));
    } catch { /* best-effort DB sync */ }
  }

  async dismissSecurityPrompt(): Promise<void> {
    this.status.update(s => ({ ...s, securityPromptDismissed: true }));
    try {
      await firstValueFrom(this.http.post<ApiResult<boolean>>(`${this.base}/Auth/security-prompt/dismiss`, {}));
    } catch { /* best-effort DB sync */ }
  }

  clearToken(): void {
    this.token.set(null);
    this.expiresAt = 0;
  }

  async ensureToken(): Promise<string | null> {
    const current = this.token();
    if (current && Date.now() < this.expiresAt - 5000) {
      return current;
    }

    const st = await this.getStatus(true);
    if (!st.hasPasscode && !st.twoFactorEnabled) {
      return '';
    }

    this.errorMessage.set(null);
    this.dialogOpen.set(true);
    return new Promise<string | null>(resolve => {
      this.pendingResolve = resolve;
    });
  }

  async submitVerification(payload: { passcode?: string; totpCode?: string; password?: string }): Promise<void> {
    this.verifying.set(true);
    this.errorMessage.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<ApiResult<{ stepUpToken: string; expiresInSeconds: number }>>(`${this.base}/Auth/step-up/verify`, payload)
      );
      if (res.isSuccess && res.value?.stepUpToken) {
        this.token.set(res.value.stepUpToken);
        this.expiresAt = Date.now() + (res.value.expiresInSeconds ?? 300) * 1000;
        this.dialogOpen.set(false);
        this.pendingResolve?.(res.value.stepUpToken);
        this.pendingResolve = null;
      } else {
        this.errorMessage.set(res.error?.description || 'Verification failed. Try again.');
      }
    } catch (err: any) {
      this.errorMessage.set(err?.error?.error?.description || 'Verification failed.');
    } finally {
      this.verifying.set(false);
    }
  }

  cancel(): void {
    this.dialogOpen.set(false);
    this.errorMessage.set(null);
    this.pendingResolve?.(null);
    this.pendingResolve = null;
  }

  async getSensitive(path: string): Promise<ApiResult<string | null> | null> {
    const tok = await this.ensureToken();
    if (tok === null) return null; // cancelled

    const headers = tok ? new HttpHeaders({ 'X-Step-Up-Token': tok }) : undefined;
    const res = await firstValueFrom(this.http.get<ApiResult<string | null>>(`${this.base}/${path}`, { headers }));
    if (!res.isSuccess && res.error?.code === 'Auth.StepUpRequired') {
      this.clearToken();
      const retryTok = await this.ensureToken();
      if (retryTok === null) return null;
      const retryHeaders = retryTok ? new HttpHeaders({ 'X-Step-Up-Token': retryTok }) : undefined;
      return firstValueFrom(this.http.get<ApiResult<string | null>>(`${this.base}/${path}`, { headers: retryHeaders }));
    }
    return res;
  }

  async postSensitive<T>(path: string, body: any): Promise<ApiResult<T> | null> {
    const tok = await this.ensureToken();
    if (tok === null) return null; // cancelled

    const headers = tok ? new HttpHeaders({ 'X-Step-Up-Token': tok }) : undefined;
    const res = await firstValueFrom(this.http.post<ApiResult<T>>(`${this.base}/${path}`, body, { headers }));
    if (!res.isSuccess && res.error?.code === 'Auth.StepUpRequired') {
      this.clearToken();
      const retryTok = await this.ensureToken();
      if (retryTok === null) return null;
      const retryHeaders = retryTok ? new HttpHeaders({ 'X-Step-Up-Token': retryTok }) : undefined;
      return firstValueFrom(this.http.post<ApiResult<T>>(`${this.base}/${path}`, body, { headers: retryHeaders }));
    }
    return res;
  }
}
