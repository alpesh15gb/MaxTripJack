import Image from 'next/image';

/* Original Max Travel "Horizon" artwork. Everything here is decorative and
 * hidden from assistive technology; the page text carries the meaning. */

const palette = {ink: '#0b2236', teal: '#0a6b73', lagoon: '#19a7a6', sun: '#f6b443', coral: '#e4572e', sand: '#f8f3ea', foam: '#dff3f1'};

/** Hero collage: an arch-framed photo, a round photo, a dotted flight path
 * and a boarding-pass card, layered over a rising sun. */
export function HeroCollage() {
  return <div className="hz-hero-art" aria-hidden="true">
    <svg className="hz-hero-sky" viewBox="0 0 600 520" focusable="false">
      <defs>
        <radialGradient id="hz-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffd88a"/>
          <stop offset=".62" stopColor={palette.sun}/>
          <stop offset="1" stopColor="#f39a3b"/>
        </radialGradient>
        <linearGradient id="hz-path" x1="0" x2="1">
          <stop offset="0" stopColor={palette.teal} stopOpacity=".15"/>
          <stop offset=".5" stopColor={palette.teal}/>
          <stop offset="1" stopColor={palette.coral}/>
        </linearGradient>
      </defs>
      <g fill="none" stroke={palette.teal} strokeOpacity=".14">
        <circle cx="400" cy="180" r="150"/>
        <circle cx="400" cy="180" r="200"/>
        <circle cx="400" cy="180" r="250"/>
      </g>
      <circle cx="400" cy="180" r="96" fill="url(#hz-sun)"/>
      <path className="hz-flight-path" d="M36 452 C 140 300, 300 96, 566 64" fill="none" stroke="url(#hz-path)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 12"/>
      <circle cx="36" cy="452" r="7" fill={palette.ink}/>
      <circle cx="36" cy="452" r="14" fill="none" stroke={palette.ink} strokeOpacity=".25"/>
      <g className="hz-plane" transform="translate(538 70) rotate(-12)">
        <path d="M-16 0 L18 -2 C 24 -2 26 2 20 3 L-16 6 Z" fill={palette.ink}/>
        <path d="M2 0 L-8 -16 L-2 -16 L12 -1 Z M2 4 L-8 20 L-2 20 L12 5 Z" fill={palette.ink}/>
        <path d="M-14 1 L-20 -8 L-16 -8 L-9 0 Z" fill={palette.coral}/>
      </g>
      <g fill={palette.lagoon} opacity=".9">
        <circle cx="92" cy="96" r="5"/><circle cx="116" cy="96" r="5"/><circle cx="140" cy="96" r="5"/>
        <circle cx="92" cy="120" r="5"/><circle cx="116" cy="120" r="5"/><circle cx="140" cy="120" r="5"/>
      </g>
    </svg>
    <div className="hz-arch"><Image src="/travel/maldives.jpg" alt="" fill preload sizes="(max-width: 900px) 62vw, 340px"/></div>
    <div className="hz-orb"><Image src="/travel/stitch/desktop-bali.webp" alt="" fill sizes="(max-width: 900px) 34vw, 180px"/></div>
    <div className="hz-ticket">
      <span className="hz-ticket-label">Boarding pass</span>
      <span className="hz-ticket-route"><b>HYD</b><svg viewBox="0 0 48 12" focusable="false"><path d="M2 6 H40" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4"/><path d="M38 1 L46 6 L38 11 Z" fill="currentColor"/></svg><b>GOI</b></span>
      <span className="hz-ticket-cities"><small>Hyderabad</small><small>Goa</small></span>
      <span className="hz-ticket-barcode"/>
    </div>
    <div className="hz-chip"><svg viewBox="0 0 20 20" focusable="false"><circle cx="10" cy="10" r="10" fill={palette.teal}/><path d="M5.5 10.4 8.6 13.3 14.5 7" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>Full price before you pay</div>
  </div>;
}

/** Quiet topographic lines used behind the hero and dark panels. */
export function HorizonContours({className = ''}: {className?: string}) {
  return <svg className={`hz-contours ${className}`} viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" strokeWidth="1.2">
      <path d="M0 320 C 200 260 340 360 560 300 S 940 200 1200 260"/>
      <path d="M0 280 C 220 220 360 320 580 260 S 960 160 1200 220"/>
      <path d="M0 240 C 240 180 380 280 600 220 S 980 120 1200 180"/>
      <path d="M0 200 C 260 140 400 240 620 180 S 1000 80 1200 140"/>
      <path d="M0 160 C 280 100 420 200 640 140 S 1020 40 1200 100"/>
    </g>
  </svg>;
}

type Spot = 'hold' | 'package' | 'tours' | 'experts';

/** Small spot illustrations for the four service tiles. */
export function SpotArt({name}: {name: Spot}) {
  const {ink, teal, lagoon, sun, coral, foam} = palette;
  return <svg className={`hz-spot hz-spot-${name}`} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
    <circle cx="112" cy="40" r="30" fill={sun} opacity=".9"/>
    <path d="M0 96 C 40 80 70 104 110 90 S 150 82 160 86 V120 H0 Z" fill={foam}/>
    {name === 'hold' && <g>
      <path d="M44 18 H100 V100 L92 94 L84 100 L76 94 L68 100 L60 94 L52 100 L44 94 Z" fill="#fff" stroke={ink} strokeWidth="2.5" strokeLinejoin="round"/>
      <path d="M56 36 H88 M56 48 H82 M56 60 H88" stroke={ink} strokeOpacity=".35" strokeWidth="3" strokeLinecap="round"/>
      <circle cx="96" cy="80" r="16" fill={teal}/>
      <path d="M89 80 L94 85 L103 75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
    </g>}
    {name === 'package' && <g>
      <rect x="30" y="54" width="60" height="38" rx="8" fill={teal}/>
      <rect x="38" y="44" width="22" height="16" rx="5" fill="#fff" stroke={ink} strokeWidth="2.5"/>
      <path d="M30 78 H90" stroke="#fff" strokeOpacity=".5" strokeWidth="2.5"/>
      <g transform="translate(108 62) rotate(-18)">
        <path d="M-22 0 L22 -3 C 29 -3 31 2 24 3 L-22 7 Z" fill={ink}/>
        <path d="M2 0 L-10 -20 L-3 -20 L14 -1 Z M2 5 L-10 25 L-3 25 L14 6 Z" fill={ink}/>
        <path d="M-20 1 L-27 -10 L-22 -10 L-14 0 Z" fill={coral}/>
      </g>
    </g>}
    {name === 'tours' && <g>
      <path d="M18 98 L56 40 L76 68 L92 50 L132 98 Z" fill={teal}/>
      <path d="M56 40 L66 55 L58 52 L50 58 Z" fill="#fff"/>
      <path d="M92 50 L102 62 L94 60 L86 64 Z" fill="#fff" opacity=".8"/>
      <rect x="86" y="70" width="52" height="30" rx="6" fill="#fff" stroke={ink} strokeWidth="2.5" transform="rotate(-8 112 85)"/>
      <path d="M100 80 H124 M100 88 H116" stroke={coral} strokeWidth="3" strokeLinecap="round" transform="rotate(-8 112 85)"/>
    </g>}
    {name === 'experts' && <g>
      <path d="M40 70 C 40 42 58 26 80 26 C 102 26 120 42 120 70" fill="none" stroke={ink} strokeWidth="7" strokeLinecap="round"/>
      <rect x="30" y="62" width="22" height="34" rx="10" fill={teal}/>
      <rect x="108" y="62" width="22" height="34" rx="10" fill={teal}/>
      <path d="M120 92 C 120 106 108 110 94 110" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round"/>
      <rect x="58" y="44" width="44" height="28" rx="12" fill="#fff" stroke={ink} strokeWidth="2.5"/>
      <circle cx="70" cy="58" r="3" fill={lagoon}/><circle cx="80" cy="58" r="3" fill={lagoon}/><circle cx="90" cy="58" r="3" fill={lagoon}/>
    </g>}
  </svg>;
}
