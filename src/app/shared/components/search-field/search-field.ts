import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

@Component({
  selector: 'app-search-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex h-11 items-center gap-2 rounded-xl border border-[var(--surface-border)]
      bg-[var(--surface-solid)] ps-3 pe-1 focus-within:border-[var(--primary-color)]">
      <i class="pi pi-search text-sm text-muted shrink-0" aria-hidden="true"></i>
      <input #field type="text" inputmode="search" autocomplete="off"
        class="self-stretch min-w-0 flex-1 border-0 bg-transparent p-0 text-base sm:text-sm text-main outline-none"
        [attr.aria-label]="label()" [placeholder]="placeholder() || label()" [value]="value()"
        (input)="value.set(field.value)" />
      @if (value()) {
        <button type="button" [attr.aria-label]="'Clear ' + label().toLowerCase()"
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-[var(--surface)] cursor-pointer"
          (click)="value.set(''); field.focus()">
          <i class="pi pi-times text-xs" aria-hidden="true"></i>
        </button>
      }
    </div>
  `
})
export class SearchField {
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly value = model('');
}
