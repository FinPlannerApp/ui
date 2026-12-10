import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StepUpService } from '../../../core/services/step-up.service';
import { sharedPrimeModules } from '../../prime-imports';

@Component({
  selector: 'app-step-up-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog header="Unlock Sensitive Details" [visible]="stepUp.dialogOpen()"
              (visibleChange)="!$event && stepUp.cancel()" [modal]="true" [style]="{ width: '24rem', maxWidth: '95vw' }" appendTo="body">
      <div class="flex flex-col gap-3">
        <p class="text-xs text-[var(--text-muted)] m-0 leading-relaxed">
          Enter your {{ mode() === 'totp' ? '6-digit Authenticator (TOTP) code' : mode() === 'password' ? 'account password' : 'Security Passcode' }}
          to reveal masked account or policy numbers (stays unlocked for 5 minutes).
        </p>

        @if (stepUp.status().hasPasscode && stepUp.status().twoFactorEnabled) {
          <div class="flex gap-1.5 text-xs">
            <button type="button" (click)="mode.set('passcode'); code.set('')"
                    class="px-2.5 py-1 rounded-lg border cursor-pointer font-semibold"
                    [ngClass]="mode() === 'passcode' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-white/5 border-white/10 text-[var(--text-muted)]'">
              Passcode
            </button>
            <button type="button" (click)="mode.set('totp'); code.set('')"
                    class="px-2.5 py-1 rounded-lg border cursor-pointer font-semibold"
                    [ngClass]="mode() === 'totp' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-white/5 border-white/10 text-[var(--text-muted)]'">
              Authenticator (TOTP)
            </button>
          </div>
        }

        <div class="flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-main">
            {{ mode() === 'totp' ? 'Authenticator Code' : mode() === 'password' ? 'Password' : 'Security Passcode' }}
          </label>
          <input pInputText [type]="mode() === 'totp' ? 'text' : 'password'" [ngModel]="code()" (ngModelChange)="code.set($event)"
                 (keydown.enter)="submit()" autocomplete="off" class="w-full"
                 [placeholder]="mode() === 'totp' ? '6-digit code' : mode() === 'password' ? 'Account password' : '4–8 digit passcode'" />
        </div>

        @if (stepUp.errorMessage()) {
          <div class="text-xs text-rose-400 font-semibold">{{ stepUp.errorMessage() }}</div>
        }
      </div>
      <ng-template pTemplate="footer">
        <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="stepUp.cancel()"></p-button>
        <p-button label="Unlock" icon="pi pi-lock-open" [loading]="stepUp.verifying()" [disabled]="!code().trim()" (onClick)="submit()"></p-button>
      </ng-template>
    </p-dialog>
  `
})
export class StepUpDialog {
  readonly stepUp = inject(StepUpService);
  readonly mode = signal<'passcode' | 'totp' | 'password'>('passcode');
  readonly code = signal('');

  constructor() {
    effect(() => {
      if (this.stepUp.dialogOpen()) {
        this.code.set('');
        const st = this.stepUp.status();
        this.mode.set(st.hasPasscode ? 'passcode' : st.twoFactorEnabled ? 'totp' : 'password');
      }
    });
  }

  submit(): void {
    const val = this.code().trim();
    if (!val) return;
    const m = this.mode();
    void this.stepUp.submitVerification({
      passcode: m === 'passcode' ? val : undefined,
      totpCode: m === 'totp' ? val : undefined,
      password: m === 'password' ? val : undefined
    });
  }
}
