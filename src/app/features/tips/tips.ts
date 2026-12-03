import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TIPS } from '../../core/data/tips';
import { SelectModule } from 'primeng/select';
import { SearchField } from '../../shared/components/search-field/search-field';

@Component({
  selector: 'app-tips',
  standalone: true,
  imports: [FormsModule, RouterLink, SearchField, SelectModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-stack w-full py-4">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight m-0">Tips &amp; how-tos</h1>
      </header>
      <div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <app-search-field label="Search tips" [placeholder]="topic() ? 'Search ' + topic().toLowerCase() + ' tips' : 'Search all tips'"
          [value]="q()" (valueChange)="q.set($event)" />
        <p-select [options]="topics" optionLabel="label" optionValue="value" ariaLabel="Filter tips by topic"
          [ngModel]="topic()" (ngModelChange)="topic.set($event)" appendTo="body" />
      </div>
      <div class="divide-y divide-[var(--surface-border)] rounded-xl border border-[var(--surface-border)] bg-[var(--surface)]">
      @for (g of groups(); track g.area) {
        <section class="px-4 py-3 sm:px-5 min-w-0">
          <div class="cluster-between mb-2">
            <h2 class="text-base font-semibold m-0">{{ g.area }}</h2>
            @if (g.commonLink) {
              <a [routerLink]="g.commonLink" class="text-sm font-medium text-[var(--primary-color)]">Open {{ g.area }} <span aria-hidden="true">→</span></a>
            }
          </div>
          <ul class="list-none m-0 p-0 flex flex-col text-sm leading-relaxed">
            @for (t of g.tips; track t.text) {
              <li class="py-3 border-t border-[var(--surface-border)] text-main">
                <p class="m-0 max-w-[80ch]">{{ t.text }}</p>
                @if (t.link && t.link !== g.commonLink) {
                  <a [routerLink]="t.link" class="block w-fit mt-1 font-medium text-[var(--primary-color)]"
                    [attr.aria-label]="'Open page for: ' + t.text">Open page <span aria-hidden="true">→</span></a>
                }
              </li>
            }
          </ul>
        </section>
      } @empty { <p class="p-4 m-0 text-sm text-muted">No tips match your filters.</p> }
      </div>
    </div>
  `
})
export class Tips {
  private route = inject(ActivatedRoute);
  readonly topics = [
    { label: 'All topics', value: '' },
    ...Array.from(new Set(TIPS.map(t => t.area))).map(area => ({ label: area, value: area }))
  ];
  private initialTopic = this.route.snapshot.queryParamMap.get('area') ?? '';
  topic = signal(this.initialTopic
    ? this.topics.find(item => item.value === this.initialTopic)?.value ?? ''
    : this.topics[1]?.value ?? '');
  q = signal(this.topic() ? '' : this.initialTopic);
  groups = computed(() => {
    const q = this.q().trim().toLowerCase();
    const topic = this.topic();
    const list = TIPS.filter(t => (!topic || t.area === topic) &&
      (!q || (t.area + ' ' + t.text).toLowerCase().includes(q)));
    const map = new Map<string, typeof TIPS>();
    for (const t of list) map.set(t.area, [...(map.get(t.area) ?? []), t]);
    return [...map].map(([area, tips]) => ({
      area, tips, commonLink: tips.find((tip, index) =>
        tip.link && tips.slice(index + 1).some(other => other.link === tip.link)
      )?.link
    }));
  });
}
