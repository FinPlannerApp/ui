import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import QRCode from 'qrcode';
import { GenericApi } from '../../../core/services/generic-api';
import { Auth } from '../../../core/services/auth';
import { StepUpService } from '../../../core/services/step-up.service';
import { ChangelogService } from '../../../core/services/changelog.service';
import { NotificationService } from '../../../core/services/notification.service';
import { sharedPrimeModules } from '../../prime-imports';

const SNOOZE_KEY = 'finplanner_security_prompt_snoozed';

/**
 * Prompts signed-in users to configure a Security Passcode and Authenticator (TOTP)
 * if they haven't set both yet. Never opens once both are configured or if the user
 * chooses "Don't ask again" (persisted in DB).
 */
@Component({
  selector: 'app-security-setup-prompt',
  standalone: true,
  imports: [FormsModule, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      header="Protect your account"
      [visible]="open()"
      (visibleChange)="onVisibleChange($event)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      [style]="{ width: '32rem' }"
      [breakpoints]="{ '640px': '95vw' }"
      styleClass="glass-dialog"
    >
      <div class="flex flex-col gap-4">
        <p class="m-0 text-sm text-muted leading-relaxed">
          Set up a quick <strong class="text-main">Security Passcode</strong> and <strong class="text-main">Authenticator (TOTP)</strong> to protect masked account numbers, sensitive actions, and new-device logins.
        </p>

        <!-- Step 1: Passcode -->
        <div class="p-3.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <i class="pi pi-key text-emerald-400"></i>
              <span class="text-sm font-bold text-main">1. Security Passcode (4–8 digits)</span>
            </div>
            @if (stepUp.status().hasPasscode) {
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">Configured</span>
            }
          </div>

          @if (!stepUp.status().hasPasscode) {
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                pInputText
                placeholder="Current password"
                [ngModel]="currentPwd()"
                (ngModelChange)="currentPwd.set($event)"
                [ngModelOptions]="{ standalone: true }"
              />
              <input
                type="password"
                pInputText
                inputmode="numeric"
                maxlength="8"
                placeholder="New 4–8 digit passcode"
                [ngModel]="passcode()"
                (ngModelChange)="passcode.set($event)"
                [ngModelOptions]="{ standalone: true }"
              />
            </div>
            <div class="flex justify-end">
              <p-button
                label="Save Passcode"
                icon="pi pi-check"
                size="small"
                severity="success"
                [loading]="busy()"
                (onClick)="savePasscode()"
              ></p-button>
            </div>
          }
        </div>

        <!-- Step 2: TOTP -->
        <div class="p-3.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <i class="pi pi-shield text-sky-400"></i>
              <span class="text-sm font-bold text-main">2. Authenticator App (TOTP)</span>
            </div>
            @if (stepUp.status().twoFactorEnabled) {
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">Configured</span>
            }
          </div>

          @if (!stepUp.status().twoFactorEnabled) {
            @if (!totpSecret()) {
              <div class="flex items-center justify-between gap-3">
                <span class="text-xs text-muted">Use Google Authenticator, Authy, or 1Password.</span>
                <p-button
                  label="Generate QR & Key"
                  icon="pi pi-qrcode"
                  size="small"
                  [outlined]="true"
                  [loading]="busy()"
                  (onClick)="startTotp()"
                ></p-button>
              </div>
            } @else {
              <div class="flex flex-col sm:flex-row items-center gap-3">
                @if (totpQrDataUrl()) {
                  <img [src]="totpQrDataUrl()" alt="Authenticator QR Code" class="w-28 h-28 rounded-lg bg-white p-1.5 shrink-0" />
                }
                <div class="flex flex-col gap-2 w-full min-w-0">
                  <div class="text-xs text-muted">Manual key:</div>
                  <code class="text-xs px-2 py-1 rounded bg-black/30 text-emerald-300 break-all select-all">{{ totpSecret() }}</code>
                  <div class="flex items-center gap-2">
                    <input
                      pInputText
                      inputmode="numeric"
                      maxlength="6"
                      placeholder="6-digit code"
                      class="w-full"
                      [ngModel]="totpCode()"
                      (ngModelChange)="totpCode.set($event)"
                      [ngModelOptions]="{ standalone: true }"
                    />
                    <p-button
                      label="Enable"
                      icon="pi pi-check"
                      size="small"
                      severity="success"
                      [loading]="busy()"
                      (onClick)="enableTotp()"
                    ></p-button>
                  </div>
                </div>
              </div>
            }
          }
        </div>
      </div>

      <ng-template pTemplate="footer">
        <div class="flex items-center justify-between gap-2 w-full pt-2">
          <p-button label="Don't ask again" [text]="true" severity="secondary" size="small" (onClick)="dontAskAgain()"></p-button>
          <p-button label="Remind me later" [outlined]="true" size="small" (onClick)="remindLater()"></p-button>
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class SecuritySetupPrompt implements OnInit {
  private api = inject(GenericApi);
  private auth = inject(Auth);
  protected stepUp = inject(StepUpService);
  private changelog = inject(ChangelogService);
  private notify = inject(NotificationService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly open = signal(false);
  readonly busy = signal(false);
  readonly currentPwd = signal('');
  readonly passcode = signal('');
  readonly totpSecret = signal<string | null>(null);
  readonly totpQrDataUrl = signal<string | null>(null);
  readonly totpCode = signal('');

  private eligibleToShow = false;

  constructor() {
    // Wait until "What's new" dialog is closed before popping up so modals never stack.
    effect(() => {
      if (this.eligibleToShow && !this.changelog.open() && !this.open()) {
        this.eligibleToShow = false;
        this.open.set(true);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    if (!this.isBrowser || !this.auth.isLoggedIn()) return;
    try {
      if (sessionStorage.getItem(SNOOZE_KEY) === '1') return;
    } catch { /* storage blocked */ }

    const st = await this.stepUp.getStatus();
    if ((st.hasPasscode && st.twoFactorEnabled) || st.securityPromptDismissed) {
      return;
    }

    if (this.changelog.open()) {
      this.eligibleToShow = true;
    } else {
      this.open.set(true);
    }
  }

  protected onVisibleChange(visible: boolean): void {
    if (!visible) this.remindLater();
  }

  protected remindLater(): void {
    this.open.set(false);
    try { sessionStorage.setItem(SNOOZE_KEY, '1'); } catch { /* ignore */ }
  }

  protected async dontAskAgain(): Promise<void> {
    this.open.set(false);
    await this.stepUp.dismissSecurityPrompt();
  }

  protected async savePasscode(): Promise<void> {
    const code = this.passcode().trim();
    const pwd = this.currentPwd();
    if (!/^\d{4,8}$/.test(code)) {
      this.notify.showError('Passcode must be 4 to 8 digits.');
      return;
    }
    if (!pwd) {
      this.notify.showError('Enter your current password.');
      return;
    }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<boolean>('Auth/passcode', { currentPassword: pwd, passcode: code }));
      if (res.isSuccess) {
        this.notify.showSuccess('Security passcode saved.');
        this.passcode.set('');
        this.currentPwd.set('');
        await this.refreshAndCheckComplete();
      } else {
        this.notify.showError(res.error?.description || 'Could not save passcode.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async startTotp(): Promise<void> {
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<{ secretKey: string; otpAuthUri: string }>('Auth/totp/setup', {}));
      if (res.isSuccess && res.value) {
        this.totpSecret.set(res.value.secretKey);
        try {
          this.totpQrDataUrl.set(await QRCode.toDataURL(res.value.otpAuthUri, { width: 160, margin: 1 }));
        } catch {
          this.totpQrDataUrl.set(null);
        }
      } else {
        this.notify.showError(res.error?.description || 'Could not start authenticator setup.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async enableTotp(): Promise<void> {
    const code = this.totpCode().trim();
    if (!/^\d{6}$/.test(code)) {
      this.notify.showError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<boolean>('Auth/totp/enable', { code }));
      if (res.isSuccess) {
        this.notify.showSuccess('Authenticator (TOTP) enabled.');
        this.totpSecret.set(null);
        this.totpQrDataUrl.set(null);
        this.totpCode.set('');
        await this.refreshAndCheckComplete();
      } else {
        this.notify.showError(res.error?.description || 'Invalid authenticator code.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async refreshAndCheckComplete(): Promise<void> {
    const st = await this.stepUp.getStatus(true);
    if (st.hasPasscode && st.twoFactorEnabled) {
      this.open.set(false);
      this.notify.showSuccess('Account security setup complete!');
    }
  }
}
