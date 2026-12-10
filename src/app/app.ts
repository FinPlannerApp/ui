import { GlobalLoader } from './shared/components/global-loader/global-loader';
import { DiagnosticsService } from './core/services/diagnostics.service';
import { UndoService } from './core/services/undo.service';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ThemeEngine } from './core/services/theme';
import { ViewportService } from './core/services/viewport.service';
import { ToastModule } from 'primeng/toast';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SessionSyncService } from './core/services/session-sync.service';
import { BackendStatusService } from './core/services/backend-status.service';
import { ProgressBarModule } from 'primeng/progressbar';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { PwaInstallService } from './core/services/pwa-install.service';
import { PwaUpdateService } from './core/services/pwa-update.service';
import { MessageService } from 'primeng/api';

import { DiagramViewerModalComponent } from './shared/components/diagram-viewer-modal/diagram-viewer-modal.component';
import { StepUpDialog } from './shared/components/step-up-dialog/step-up-dialog';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastModule, DialogModule, ButtonModule, ProgressBarModule, ConfirmDialogModule, DiagramViewerModalComponent, GlobalLoader, StepUpDialog],
  templateUrl: './app.html',
})
export class App {
  private themeEngine = inject(ThemeEngine);
  private viewport = inject(ViewportService); // starts breakpoint tracking (sets html[data-bp])
  private sessionSync = inject(SessionSyncService);
  protected backendStatus = inject(BackendStatusService);
  protected readonly title = signal('Financial Management App');
  protected pwaInstall = inject(PwaInstallService);
  private pwaUpdate = inject(PwaUpdateService);
  private messageService = inject(MessageService);
  protected undo = inject(UndoService);

  isSessionLocked = signal(false);

  private router = inject(Router);

  constructor() {
    // Start the rolling record that a bug report can carry (errors, API calls, steps).
    inject(DiagnosticsService).install();
    // Initialize PWA update checking
    this.pwaUpdate.initialize();

    this.sessionSync.state$.subscribe(state => {
      // Don't lock session on public pages (login, register, reset-password etc)
      const isPublicPage = this.router.url.includes('/login') ||
        this.router.url.includes('/register') ||
        this.router.url.includes('/reset-password') ||
        this.router.url.includes('/forgot-password');

      if (!isPublicPage) {
        this.isSessionLocked.set(state === 'locked');
      }
    });
  }

  takeOverSession() {
    this.sessionSync.takeOver();
    this.isSessionLocked.set(false);
  }

  closeTab() {
    window.close();
    // Fallback if window.close() is blocked
    window.location.href = 'about:blank';
  }

  installPwa() {
    this.pwaInstall.promptInstall();
  }

  dismissInstall() {
    this.pwaInstall.wasDismissed.set(true);
  }

  reloadApp() {
    this.pwaUpdate.activateUpdate();
  }
}
