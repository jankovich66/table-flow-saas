import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ConnectionStatus } from '../core/realtime/realtime.service';

const VIEW: Record<ConnectionStatus, { label: string; color: string }> = {
  online: { label: 'Uživo', color: 'bg-emerald-400' },
  connecting: { label: 'Povezivanje…', color: 'bg-slate-500' },
  offline: { label: 'Veza je prekinuta', color: 'bg-rose-400' },
};

@Component({
  selector: 'app-connection-badge',
  template: `
    <p class="flex items-center gap-2 text-sm text-slate-300" role="status">
      <span class="size-2 rounded-full" [class]="view().color"></span>
      {{ view().label }}
    </p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionBadge {
  readonly status = input.required<ConnectionStatus>();
  protected readonly view = computed(() => VIEW[this.status()]);
}
