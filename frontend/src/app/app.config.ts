import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreloadAllModules, TitleStrategy, provideRouter, withInMemoryScrolling, withPreloading, withViewTransitions } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { routes } from './app.routes';
import { BinSightTitleStrategy } from './core/title.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      // Load every page in the background after start-up, so switching pages never waits on a download.
      withPreloading(PreloadAllModules),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      // Animate page changes; skip it when only the query string changes (e.g. a filter on the same page).
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ transition, from, to }) => {
          if (from.firstChild?.routeConfig === to.firstChild?.routeConfig) transition.skipTransition();
        }
      })
    ),
    { provide: TitleStrategy, useExisting: BinSightTitleStrategy },
    provideHttpClient()
  ]
};
