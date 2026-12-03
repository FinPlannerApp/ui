import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { firstValueFrom } from 'rxjs';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Category, TransactionCategory } from '../category';
import { CategoryForm } from '../category-form/category-form';
import { NotificationService } from '../../../core/services/notification.service';
import { PaginatorModule } from 'primeng/paginator';
import { SearchField } from '../../../shared/components/search-field/search-field';

interface Group { parent: TransactionCategory; children: TransactionCategory[]; }

/** Transaction categories as a tree: main categories with their sub-categories underneath. */
@Component({
  selector: 'app-category-manager',
  standalone: true,
  imports: [FormsModule, RouterLink, PaginatorModule, SearchField, ...sharedPrimeModules],
  providers: [DialogService, ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-stack w-full py-4">
      <nav class="text-xs"><a routerLink="/app/dashboard" class="no-underline text-[var(--text-muted)]">← Back to dashboard</a></nav>
      <header class="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight m-0">Transaction categories</h1>
        </div>
        <p-button label="New category" icon="pi pi-plus" (onClick)="open()"></p-button>
      </header>

      <app-search-field label="Search categories" placeholder="Search categories and subcategories"
        [value]="q()" (valueChange)="q.set($event); first.set(0); expanded.set(emptyExpansion)" />

      @if (loading()) { <p class="text-sm" style="color:var(--text-dim)">Loading…</p> }

      <div class="rounded-xl border border-[var(--surface-border)] bg-[var(--surface)] divide-y divide-[var(--surface-border)]">
      @for (g of visibleGroups(); track g.parent.id) {
        <section class="px-3 py-2 sm:px-5">
          <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1">
            <div class="min-w-0">
            <h2 class="text-base font-medium m-0 flex items-center gap-2 min-w-0 [overflow-wrap:anywhere]">
              <i class="pi pi-folder text-muted shrink-0" aria-hidden="true"></i>{{ g.parent.name }}
              @if (g.parent.isTransferCategory) { <span class="text-xs font-normal text-muted">Transfer</span> }
            </h2>
            @if (g.children.length) {
              <button type="button" class="ml-6 py-1 px-0 cursor-pointer border-0 bg-transparent text-xs text-muted hover:text-main"
                [attr.aria-expanded]="isExpanded(g.parent.id)" [attr.aria-controls]="'children-' + g.parent.id"
                (click)="toggle(g.parent.id)">
                <i class="pi mr-1" [class.pi-chevron-down]="isExpanded(g.parent.id)"
                  [class.pi-chevron-right]="!isExpanded(g.parent.id)" aria-hidden="true"></i>
                {{ g.children.length }} {{ g.children.length === 1 ? 'subcategory' : 'subcategories' }}
              </button>
            }
            </div>
            <div class="flex flex-wrap items-center gap-1 shrink-0">
              @if (!g.parent.isTransferCategory) {
                <p-button icon="pi pi-plus" size="small" [text]="true" [rounded]="true" pTooltip="Add subcategory"
                  [ariaLabel]="'Sub-category for ' + g.parent.name" (onClick)="open(undefined, g.parent.id)"></p-button>
              }
              <p-button icon="pi pi-pencil" size="small" [text]="true" [rounded]="true" pTooltip="Edit" [ariaLabel]="'Edit ' + g.parent.name" (onClick)="open(g.parent)"></p-button>
              <p-button icon="pi pi-trash" size="small" [text]="true" [rounded]="true" severity="secondary" pTooltip="Delete"
                [ariaLabel]="'Delete ' + g.parent.name" (onClick)="remove(g.parent)"></p-button>
            </div>
          </div>
          @if (g.children.length && isExpanded(g.parent.id)) {
            <ul [id]="'children-' + g.parent.id" class="list-none m-0 mt-1 p-0 pl-3 sm:pl-6 flex flex-col">
              @for (c of g.children; track c.id) {
                <li class="flex items-center justify-between gap-2 py-1.5 pl-3 border-t border-[var(--surface-border)]">
                  <span class="text-sm min-w-0 [overflow-wrap:anywhere]"><i class="pi pi-angle-right text-[10px] mr-1.5" style="color:var(--text-dim)"></i>{{ c.name }}</span>
                  <span class="flex items-center shrink-0">
                    <p-button icon="pi pi-pencil" size="small" [text]="true" [rounded]="true" pTooltip="Edit or move" [ariaLabel]="'Edit ' + c.name" (onClick)="open(c)"></p-button>
                    <p-button icon="pi pi-trash" size="small" [text]="true" [rounded]="true" severity="secondary" pTooltip="Delete"
                      [ariaLabel]="'Delete ' + c.name" (onClick)="remove(c)"></p-button>
                  </span>
                </li>
              }
            </ul>
          }
        </section>
      } @empty {
        @if (!loading()) { <p class="text-sm" style="color:var(--text-dim)">No categories {{ q() ? 'match your search' : 'yet' }}.</p> }
      }
      </div>
      @if (groups().length > pageSize) {
        <p-paginator [first]="first()" [rows]="pageSize" [totalRecords]="groups().length"
          (onPageChange)="first.set($event.first ?? 0)" />
      }
    </div>
  `
})
export class CategoryManager implements OnInit {
  private categories = inject(Category);
  private dialogs = inject(DialogService);
  private confirm = inject(ConfirmationService);
  private notify = inject(NotificationService);

  all = signal<TransactionCategory[]>([]);
  loading = signal(true);
  q = signal('');
  first = signal(0);
  readonly emptyExpansion: ReadonlyMap<number, boolean> = new Map();
  expanded = signal(this.emptyExpansion);
  isExpanded(id: number): boolean {
    return this.expanded().get(id) ?? !!this.q().trim();
  }
  toggle(id: number): void {
    const open = !this.isExpanded(id);
    this.expanded.update(current => new Map(current).set(id, open));
  }
  readonly pageSize = 12;
  visibleGroups = computed(() => this.groups().slice(this.first(), this.first() + this.pageSize));

  groups = computed<Group[]>(() => {
    const q = this.q().trim().toLowerCase();
    const list = this.all();
    const parents = list.filter(c => !c.parentCategoryId);
    return parents.map(parent => ({ parent, children: list.filter(c => c.parentCategoryId === parent.id) }))
      .filter(g => !q || g.parent.name.toLowerCase().includes(q) || g.children.some(c => c.name.toLowerCase().includes(q)))
      .map(g => (q && !g.parent.name.toLowerCase().includes(q)) ? { ...g, children: g.children.filter(c => c.name.toLowerCase().includes(q)) } : g);
  });

  async ngOnInit(): Promise<void> { await this.reload(); }

  private async reload(): Promise<void> {
    this.loading.set(true);
    try {
      this.all.set(await firstValueFrom(this.categories.getTransactionCategories(true)));
      if (this.first() >= this.groups().length) this.first.set(0);
    }
    finally { this.loading.set(false); }
  }

  open(item?: TransactionCategory, parentCategoryId?: number): void {
    const ref = this.dialogs.open(CategoryForm, {
      header: item ? `Edit "${item.name}"` : (parentCategoryId ? 'New sub-category' : 'New category'),
      width: '460px', style: { maxWidth: '92vw' }, modal: true,
      data: { endpoint: 'TransactionCategories', itemToEdit: item, parentCategoryId }
    });
    ref?.onClose.subscribe(async (r: unknown) => { if (r) await this.reload(); });
  }

  remove(c: TransactionCategory): void {
    if (this.all().some(item => item.parentCategoryId === c.id)) {
      this.notify.showError('Delete or move its sub-categories first.');
      return;
    }
    this.confirm.confirm({
      header: 'Delete category', icon: 'pi pi-exclamation-triangle', acceptButtonStyleClass: 'p-button-danger',
      message: `Delete "${c.name}"? Transactions already filed under it keep their history.`,
      accept: async () => {
        try { await firstValueFrom(this.categories.deleteTransactionCategory(c.id)); await this.reload(); }
        catch (e: any) { this.notify.showError(e?.description || e?.message || 'Could not delete.'); }
      }
    });
  }
}
