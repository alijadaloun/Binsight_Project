import { Injectable, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class RefreshService {
  private readonly allowed = [5, 15, 30, 60];
  private readonly storageKey = 'binsight-refresh-interval';
  readonly seconds = signal(this.initialSeconds());
  readonly remaining = signal(this.seconds());
  private dueAt = Date.now() + this.seconds() * 1000;
  private readonly tickSubject = new Subject<void>();
  // Each page loads immediately, then again whenever the countdown reaches zero.
  readonly ticks$: Observable<void> = new Observable((subscriber) => {
    subscriber.next();
    const subscription = this.tickSubject.subscribe(subscriber);
    return () => subscription.unsubscribe();
  });

  constructor() {
    setInterval(() => this.advance(), 250);
  }

  setSeconds(value: number): void {
    if (!this.allowed.includes(value)) return;
    localStorage.setItem(this.storageKey, String(value));
    this.seconds.set(value);
    this.arm(value);
  }

  private advance(): void {
    const leftMs = this.dueAt - Date.now();
    if (leftMs <= 0) {
      this.arm(this.seconds());
      this.tickSubject.next();
      return;
    }
    const left = Math.ceil(leftMs / 1000);
    if (left !== this.remaining()) this.remaining.set(left);
  }

  private arm(seconds: number): void {
    this.dueAt = Date.now() + seconds * 1000;
    this.remaining.set(seconds);
  }

  private initialSeconds(): number {
    const value = Number(localStorage.getItem(this.storageKey));
    return this.allowed.includes(value) ? value : 5;
  }
}
