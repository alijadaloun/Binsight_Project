import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RefreshService } from '../core/refresh.service';

@Component({
  imports: [FormsModule],
  template: `
    <div class="page-heading"><div><p class="eyebrow">SYSTEM</p><h1>Settings</h1><p>Monitoring configuration</p></div></div>
    <section class="settings-section"><h2>Data source</h2><div class="setting-row"><span>Monitoring API</span><strong>BinSight backend</strong></div><div class="setting-row"><label for="refresh-select">Refresh interval</label><select id="refresh-select" [ngModel]="refresh.seconds()" (ngModelChange)="refresh.setSeconds(+$event)"><option [ngValue]="5">5 seconds</option><option [ngValue]="15">15 seconds</option><option [ngValue]="30">30 seconds</option><option [ngValue]="60">60 seconds</option></select></div><div class="setting-row"><span>Location</span><strong>Amchit, Lebanon</strong></div></section>
    <section class="settings-section"><h2>Operational thresholds</h2><div class="setting-row"><span>Not full</span><strong>Under 80%</strong></div><div class="setting-row"><span>Full</span><strong>80% or more</strong></div><div class="setting-row"><span>Fallen over</span><strong>Leaning 45° or more</strong></div></section>
  `
})
export class SettingsPage { readonly refresh = inject(RefreshService); }
