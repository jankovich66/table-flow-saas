import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppHeader } from './shared/app-header';

@Component({
  selector: 'app-root',
  imports: [AppHeader, RouterOutlet],
  template: '<app-header /><router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
