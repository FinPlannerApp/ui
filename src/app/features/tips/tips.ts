import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TIPS } from '../../core/data/tips';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'app-tips',
  standalone: true,
  imports: [FormsModule, RouterLink, IconFieldModule, InputIconModule, InputTextModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page page-stack py-4">
      <header>
        <h1 class="text-2xl font-extrabold m-0">Tips &amp; how-tos</h1>
      </header>
      <p-iconfield class="w-full max-w-xl">
        <p-inputicon class="pi pi-search" />
        <input pInputText class="w-full" placeholder="Search tips" aria-label="Search tips" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      </p-iconfield>
      <div class="grid-auto items-start" style="--min: 23rem">
      @for (g of groups(); track g.area) {
        <section class="glass-card p-4 sm:p-5 rounded-2xl min-w-0">
          <h2 class="text-base font-semibold m-0 mb-3">{{ g.area }}</h2>
          <ul class="list-none m-0 p-0 flex flex-col text-sm leading-relaxed">
            @for (t of g.tips; track t.text) {
              <li class="py-3 border-t border-[var(--surface-border)] text-muted">
                {{ t.text }}
                @if (t.link) { <a [routerLink]="t.link" class="block w-fit mt-1 font-medium text-[var(--primary-color)]">Open {{ t.area }} <span aria-hidden="true">→</span></a> }
              </li>
            }
          </ul>
        </section>
      } @empty { <p class="text-sm" style="color:var(--text-dim)">No tips match “{{ q() }}”.</p> }
      </div>
    </div>
  `
})
export class Tips {
  private route = inject(ActivatedRoute);
  q = signal(this.route.snapshot.queryParamMap.get('area') ?? '');
  groups = computed(() => {
    const q = this.q().trim().toLowerCase();
    const list = q ? TIPS.filter(t => (t.area + ' ' + t.text).toLowerCase().includes(q)) : TIPS;
    const map = new Map<string, typeof TIPS>();
    for (const t of list) map.set(t.area, [...(map.get(t.area) ?? []), t]);
    return [...map].map(([area, tips]) => ({ area, tips }));
  });
}
