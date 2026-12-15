export interface StoreProduct {
  id: string;
  appId: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  tagline: string;
  description: string;
  variants: string[];
  specs: Array<{ label: string; value: string }>;
  imageAssetFile?: string;
  svgKind?: 'dac' | 'pen' | 'tray' | 'candle' | 'stone' | 'towel';
  featured: boolean;
}

export const STORE_CATALOGS: Record<string, StoreProduct[]> = {
  app_kintex_store: [
    {
      id: 'ktx-kbd-01',
      appId: 'app_kintex_store',
      sku: 'KTX-M75-BRASS',
      name: 'Monolith 75 Mechanical Keyboard',
      category: 'Input Hardware',
      price: 340,
      stock: 18,
      tagline: 'CNC-milled 6063 aluminum chassis with solid brass Esc artisan.',
      description:
        'Engineered for tactile acoustic clarity. Gasket-mounted FR4 plate, hot-swappable linear switches, and coiled aviation USB-C tether.',
      variants: ['Anodized Slate / Brass', 'Bead-Blasted Graphite', 'Matte Obsidian'],
      specs: [
        { label: 'Chassis', value: '6063 CNC Aluminum' },
        { label: 'Weight', value: '1.85 kg' },
        { label: 'Interface', value: 'USB-C / QMK Firmware' },
      ],
      imageAssetFile: 'store1_mechanical_keyboard_1797278030927.jpg',
      featured: true,
    },
    {
      id: 'ktx-spk-02',
      appId: 'app_kintex_store',
      sku: 'KTX-REF-01',
      name: 'REF-1 Studio Reference Monitor',
      category: 'Acoustic Audio',
      price: 580,
      stock: 11,
      tagline: 'Near-field bi-amplified monitor with brushed brass baffle.',
      description:
        'Precision acoustic enclosure machined from low-resonance composite and anodized aluminum. Tuned for flat studio response from 45Hz to 24kHz.',
      variants: ['Brushed Brass / Matte Black', 'Raw Titanium / Slate'],
      specs: [
        { label: 'Drivers', value: '4" Kevlar Woofer + 1" Dome' },
        { label: 'Power', value: '90W Class-D Bi-Amp' },
        { label: 'Inputs', value: 'Balanced TRS / RCA' },
      ],
      imageAssetFile: 'store1_studio_speaker_1797278030483.jpg',
      featured: true,
    },
    {
      id: 'ktx-lmp-03',
      appId: 'app_kintex_store',
      sku: 'KTX-ARC-03',
      name: 'Cantilever Bronze Desk Lamp',
      category: 'Task Lighting',
      price: 295,
      stock: 24,
      tagline: 'Articulated blackened steel arm with spun bronze reflector.',
      description:
        'Counterbalanced dual-axis task luminaire featuring high-CRI 2700K warm LED illumination and stepless rotary dimming at the base.',
      variants: ['Spun Bronze / Matte Steel', 'Smoked Pewter'],
      specs: [
        { label: 'Color Temp', value: '2700K · CRI 97+' },
        { label: 'Reach', value: '640 mm Articulated' },
        { label: 'Finish', value: 'Hand-Brushed Bronze' },
      ],
      imageAssetFile: 'store1_desk_lamp_1797278030764.jpg',
      featured: true,
    },
    {
      id: 'ktx-dac-04',
      appId: 'app_kintex_store',
      sku: 'KTX-DAC-04',
      name: 'Hearth R-2R Desktop DAC & Amp',
      category: 'Acoustic Audio',
      price: 460,
      stock: 9,
      tagline: 'Discrete resistor-ladder converter with knurled volume attenuator.',
      description:
        'Zero-jitter USB audio bridge paired with a discrete Class-A headphone amplifier. Machined aluminum volume wheel with optical detent.',
      variants: ['Graphite / Amber Dial', 'Silver Anodized'],
      specs: [
        { label: 'Architecture', value: '24-Bit Discrete R-2R' },
        { label: 'Outputs', value: '4.4mm Balanced + 6.35mm' },
        { label: 'THD+N', value: '0.0018%' },
      ],
      imageAssetFile: 'store1_desktop_dac_1797279628407.jpg',
      svgKind: 'dac',
      featured: false,
    },
    {
      id: 'ktx-pen-05',
      appId: 'app_kintex_store',
      sku: 'KTX-PEN-05',
      name: 'Grade-5 Titanium Bolt Instrument',
      category: 'Desk Objects',
      price: 125,
      stock: 42,
      tagline: 'Micro-grooved titanium barrel with phosphor-bronze bolt mechanism.',
      description:
        'Turned on a Swiss-type lathe to 0.01mm tolerances. Balanced center of gravity for long drafting and technical annotation sessions.',
      variants: ['Raw Machined Titanium', 'DLC Charcoal'],
      specs: [
        { label: 'Alloy', value: 'Ti-6Al-4V Grade 5' },
        { label: 'Refill', value: 'Schmidt EasyFlow 9000' },
        { label: 'Mass', value: '34 g' },
      ],
      imageAssetFile: 'store1_titanium_pen_1797279628591.jpg',
      svgKind: 'pen',
      featured: false,
    },
    {
      id: 'ktx-try-06',
      appId: 'app_kintex_store',
      sku: 'KTX-TRY-06',
      name: 'Basalt & Cork Valet Architecture Tray',
      category: 'Desk Objects',
      price: 88,
      stock: 31,
      tagline: 'Milled anodized tray with Portuguese high-density dark cork inlay.',
      description:
        'Keeps everyday hardware, watches, and mechanical keys organized without surface abrasion.',
      variants: ['Charcoal Aluminum / Dark Cork', 'Raw Brass / Slate Cork'],
      specs: [
        { label: 'Dimensions', value: '240 × 120 × 18 mm' },
        { label: 'Liner', value: '3mm High-Density Cork' },
        { label: 'Base', value: 'Micro-suction silicone' },
      ],
      imageAssetFile: 'store1_valet_tray_1797279628279.jpg',
      svgKind: 'tray',
      featured: false,
    },
  ],
  app_vespera_home: [
    {
      id: 'vsp-ser-01',
      appId: 'app_vespera_home',
      sku: 'VSP-BOT-04',
      name: 'Infusion No. 4 Botanical Facial Serum',
      category: 'Botanical Apothecary',
      price: 94,
      stock: 34,
      tagline: 'Cold-pressed sea buckthorn, squalane, and blue tansy concentrate.',
      description:
        'Formulated in small batches in smoked UV-protective amber glass. Restores barrier lipid balance without synthetic fragrance or silicones.',
      variants: ['30 ml Dropper', '50 ml Apothecary Refill'],
      specs: [
        { label: 'Origin', value: 'Cold-Pressed Botanical' },
        { label: 'Vessel', value: 'UV Amber Apothecary Glass' },
        { label: 'Usage', value: '3–4 drops morning & evening' },
      ],
      imageAssetFile: 'store2_amber_serum_1797278032342.jpg',
      featured: true,
    },
    {
      id: 'vsp-car-02',
      appId: 'app_vespera_home',
      sku: 'VSP-CER-02',
      name: 'Sage Glaze Pour-Over Carafe Set',
      category: 'Ceramic Tableware',
      price: 138,
      stock: 15,
      tagline: 'Wheel-thrown stoneware dripper, carafe, and espresso vessel.',
      description:
        'Fired at 1260°C with a mineral sage-celadon glaze and exposed raw grogged stoneware foot. Designed for heat retention and balanced extraction.',
      variants: ['Celadon Sage Set', 'Warm Limestone Matte'],
      specs: [
        { label: 'Capacity', value: '500 ml Carafe + 180 ml Cup' },
        { label: 'Clay Body', value: 'High-Fire Iron Stoneware' },
        { label: 'Care', value: 'Dishwasher safe' },
      ],
      imageAssetFile: 'store2_ceramic_carafe_1797278031503.jpg',
      featured: true,
    },
    {
      id: 'vsp-dif-03',
      appId: 'app_vespera_home',
      sku: 'VSP-FRA-03',
      name: 'Hinoki & Cedar Frosted Reed Diffuser',
      category: 'Home Fragrance',
      price: 78,
      stock: 27,
      tagline: 'Hand-sculpted frosted glass vessel with solid turned cedarwood collar.',
      description:
        'Japanese hinoki cypress, dry Atlas cedar, and damp vetiver root suspended in a clean, phthalate-free botanical carrier base.',
      variants: ['200 ml Vessel + Reeds', '200 ml Oil Refill'],
      specs: [
        { label: 'Notes', value: 'Hinoki · Atlas Cedar · Vetiver' },
        { label: 'Longevity', value: '14–16 Weeks Diffusion' },
        { label: 'Collar', value: 'Oiled American Cedar' },
      ],
      imageAssetFile: 'store2_linen_diffuser_1797278032236.jpg',
      featured: true,
    },
    {
      id: 'vsp-cnd-04',
      appId: 'app_vespera_home',
      sku: 'VSP-CND-04',
      name: 'Smoked Fig & Clay Vessel Candle',
      category: 'Home Fragrance',
      price: 56,
      stock: 41,
      tagline: 'Beeswax-rapeseed blend poured into a reusable terracotta-grey vessel.',
      description:
        'Earthy fig leaf, crushed cardamom, and charred palo santo with a crackling organic cotton-linen wick.',
      variants: ['240 g Standard', '420 g Double-Wick'],
      specs: [
        { label: 'Burn Time', value: '55 Hours' },
        { label: 'Wax', value: '100% Rapeseed & Beeswax' },
        { label: 'Vessel', value: 'Reusable Stoneware' },
      ],
      imageAssetFile: 'store2_vessel_candle_1797279630792.jpg',
      svgKind: 'candle',
      featured: false,
    },
    {
      id: 'vsp-stn-05',
      appId: 'app_vespera_home',
      sku: 'VSP-STN-05',
      name: 'Honed Travertine Soap & Brush Plinth',
      category: 'Bath Objects',
      price: 64,
      stock: 22,
      tagline: 'Cut from solid Italian vein-cut travertine with subtle drainage bevel.',
      description:
        'Architectural bath plinth with natural porous warmth that ages gracefully beside ceramic basins.',
      variants: ['Roman Cream Travertine', 'Silver Vein Travertine'],
      specs: [
        { label: 'Material', value: 'Solid Italian Travertine' },
        { label: 'Dimensions', value: '180 × 105 × 22 mm' },
        { label: 'Finish', value: 'Unfilled Honed Matte' },
      ],
      imageAssetFile: 'store2_travertine_plinth_1797279629561.jpg',
      svgKind: 'stone',
      featured: false,
    },
    {
      id: 'vsp-twl-06',
      appId: 'app_vespera_home',
      sku: 'VSP-LIN-06',
      name: 'Belgian Flax Waffle Bath Sheet',
      category: 'Bath Objects',
      price: 112,
      stock: 19,
      tagline: 'Heavyweight 440gsm stone-washed European flax linen.',
      description:
        'Deep honeycomb weave dries rapidly while softening with every wash. Finished with herringbone hanging loop.',
      variants: ['Oatmeal Undyed', 'Eucalyptus Sage'],
      specs: [
        { label: 'Weave', value: '440 gsm Honeycomb Linen' },
        { label: 'Dimensions', value: '100 × 160 cm' },
        { label: 'Origin', value: 'Woven in Lithuania' },
      ],
      imageAssetFile: 'store2_linen_towel_1797279631372.jpg',
      svgKind: 'towel',
      featured: false,
    },
  ],
};

export function renderProductSvgFallback(product: StoreProduct): string {
  const isVespera = product.appId === 'app_vespera_home';
  const bg1 = isVespera ? '#1A1E1B' : '#14171D';
  const bg2 = isVespera ? '#121513' : '#0D1014';
  const accent = isVespera ? '#84B396' : '#D49A45';

  let shape = '';
  switch (product.svgKind) {
    case 'dac':
      shape = `<rect x="220" y="210" width="360" height="160" rx="14" fill="#1D222B" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
               <circle cx="505" cy="290" r="42" fill="#14181F" stroke="${accent}" stroke-width="3"/>
               <circle cx="505" cy="290" r="10" fill="${accent}"/>
               <rect x="255" y="255" width="160" height="16" rx="4" fill="rgba(255,255,255,0.12)"/>
               <circle cx="268" cy="316" r="8" fill="${accent}"/>
               <circle cx="304" cy="316" r="8" fill="rgba(255,255,255,0.22)"/>`;
      break;
    case 'pen':
      shape = `<g transform="rotate(-18 400 285)">
               <rect x="170" y="268" width="420" height="32" rx="16" fill="#232832" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
               <polygon points="590,268 638,284 590,300" fill="${accent}"/>
               <rect x="225" y="260" width="90" height="8" rx="4" fill="${accent}"/>
               </g>`;
      break;
    case 'tray':
      shape = `<rect x="190" y="220" width="420" height="140" rx="22" fill="#1D2129" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
               <rect x="214" y="242" width="372" height="96" rx="12" fill="#2A241E" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>`;
      break;
    case 'candle':
      shape = `<rect x="315" y="205" width="170" height="175" rx="16" fill="#232724" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
               <ellipse cx="400" cy="205" rx="85" ry="18" fill="#2D332E" stroke="${accent}" stroke-opacity="0.5"/>
               <path d="M400 155 C410 175 410 190 400 196 C390 190 390 175 400 155 Z" fill="#D49A45"/>`;
      break;
    case 'stone':
      shape = `<polygon points="210,275 400,220 590,275 400,330" fill="#2C302B" stroke="rgba(255,255,255,0.15)" stroke-width="1.5"/>
               <polygon points="210,275 400,330 400,375 210,320" fill="#202420"/>
               <polygon points="590,275 400,330 400,375 590,320" fill="#191C19"/>`;
      break;
    default:
      shape = `<rect x="245" y="200" width="310" height="170" rx="14" fill="#242925" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
               <line x1="275" y1="240" x2="525" y2="240" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 8"/>
               <line x1="275" y1="285" x2="525" y2="285" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 8"/>
               <line x1="275" y1="330" x2="525" y2="330" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 8"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#g)"/>
    ${shape}
    <text x="400" y="458" text-anchor="middle" fill="#E6E9EF" font-family="system-ui, sans-serif" font-size="20" font-weight="600">${product.name.replace(/[<>&"']/g, '')}</text>
    <text x="400" y="490" text-anchor="middle" fill="#8B94A5" font-family="monospace" font-size="13">${product.sku} · ${product.category}</text>
  </svg>`;
}
