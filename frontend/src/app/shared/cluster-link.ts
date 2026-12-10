import { Component, HostListener, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DisplayNamePipe } from './display-name';

// Only one bubble is open on the page at a time.
const openKey = signal<string | null>(null);
let nextId = 0;

/** A cluster chip; clicking it pops a small "Show on map" bubble that opens the Map page zoomed to that cluster. */
@Component({
  selector: 'app-cluster-link',
  imports: [RouterLink, DisplayNamePipe],
  template: `
    <button type="button" class="chip" [class.active]="open()" [attr.aria-expanded]="open()" (click)="toggle($event)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
      {{ clusterId() | displayName }}
    </button>
    @if (open()) {
      <a class="bubble" role="link" [routerLink]="['/map']" [queryParams]="{ cluster: clusterId() }" (click)="$event.stopPropagation(); close()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>
        Show on map
      </a>
    }
  `,
  styles: [`
    :host { position: relative; display: inline-block; }
    .chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px 4px 7px; border: 1px solid #cfe3df; border-radius: 999px; background: #f3f9f8; color: #0b6e64; font: inherit; font-size: 12px; font-weight: 650; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s, box-shadow .15s; }
    .chip:hover, .chip.active { background: #dcf1ef; border-color: #16846b; }
    .chip:focus-visible { outline: 2px solid #16846b; outline-offset: 2px; }
    .chip svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .bubble { position: absolute; z-index: 30; left: 50%; bottom: calc(100% + 10px); display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 10px; background: #16846b; color: #fff; font-size: 12px; font-weight: 700; white-space: nowrap; text-decoration: none; box-shadow: 0 8px 20px rgba(15, 42, 42, .22); transform-origin: 50% 100%; animation: pop .16s ease-out both; translate: -50% 0; }
    .bubble::after { content: ''; position: absolute; left: 50%; top: 100%; translate: -50% 0; border: 6px solid transparent; border-top-color: #16846b; }
    .bubble:hover { background: #0f6f5a; }
    .bubble:hover::after { border-top-color: #0f6f5a; }
    .bubble svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    @keyframes pop { from { opacity: 0; transform: scale(.85) translateY(4px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .bubble { animation: none; } }
  `]
})
export class ClusterLink {
  readonly clusterId = input.required<string>();
  private readonly key = `cluster-link-${nextId++}`;
  readonly open = computed(() => openKey() === this.key);

  toggle(event: Event): void {
    event.stopPropagation();
    openKey.set(this.open() ? null : this.key);
  }

  close(): void { openKey.set(null); }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  onOutside(): void { if (this.open()) this.close(); }
}
