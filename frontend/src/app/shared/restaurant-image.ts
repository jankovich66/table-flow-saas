import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

/** Slika restorana; bez nje, ili ako ne može da se učita, crtež sale sa inicijalima. */
@Component({
  selector: 'app-restaurant-image',
  template: `
    @if (imageUrl() && !failed()) {
      <img
        [src]="imageUrl()"
        alt=""
        referrerpolicy="no-referrer"
        class="size-full object-cover"
        (error)="failed.set(true)"
      />
    } @else {
      <svg
        viewBox="0 0 400 160"
        preserveAspectRatio="xMidYMid slice"
        class="size-full bg-slate-800"
        aria-hidden="true"
        data-fallback
      >
        <g class="fill-slate-700/40 stroke-slate-600/60" stroke-width="1.5">
          <circle cx="50" cy="40" r="24" />
          <circle cx="352" cy="120" r="28" />
          <rect x="300" y="18" width="78" height="40" rx="8" />
          <rect x="22" y="100" width="88" height="42" rx="8" />
          <circle cx="140" cy="16" r="20" />
          <circle cx="256" cy="148" r="22" />
        </g>
        <text
          x="200"
          y="82"
          text-anchor="middle"
          dominant-baseline="central"
          class="fill-slate-200 text-[52px] font-extrabold tracking-tight"
        >
          {{ initials() }}
        </text>
      </svg>
    }
  `,
  host: { class: 'block overflow-hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantImage {
  readonly name = input.required<string>();
  readonly imageUrl = input.required<string | null>();

  protected readonly failed = linkedSignal<string | null, boolean>({
    source: this.imageUrl,
    computation: () => false,
  });
  protected readonly initials = computed(() =>
    this.name()
      .split(/\s+/)
      .filter((word) => /^[\p{L}\p{N}]/u.test(word))
      .slice(0, 2)
      .map((word) => [...word][0].toUpperCase())
      .join(''),
  );
}
