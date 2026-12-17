export const clerkAppearance = {
  cssLayerName: 'clerk',
  variables: {
    colorPrimary: '#eeede8',
    colorTextOnPrimaryBackground: '#1d2027',
    colorBackground: '#262a32',
    colorInputBackground: '#2f343d',
    colorInputText: '#eeede8',
    colorText: '#eeede8',
    colorTextSecondary: '#a0a6b1',
    colorNeutral: '#ffffff',
    colorDanger: '#f29bc2',
    fontFamily: 'var(--font-figtree)',
    fontSize: '15px',
    borderRadius: '14px',
  },
  elements: {
    rootBox: 'w-full',
    cardBox:
      'w-full! max-w-none! rounded-none! bg-transparent! shadow-none! border-0! overflow-hidden!',
    card: 'rounded-none! bg-transparent! shadow-none! border-0! px-1! py-2! gap-5!',
    header: 'hidden',
    socialButtonsBlockButton:
      'h-12! rounded-xl! border! border-white/20! bg-transparent! text-ink! shadow-none! font-semibold! text-[15px]! hover:bg-surface-2!',
    dividerLine: 'bg-line!',
    dividerText: 'text-faint! text-[13px]!',
    formFieldLabel: 'text-[13.5px]! font-semibold! text-ink-2!',
    formFieldInput:
      'h-[50px]! max-h-none! rounded-xl! px-4! text-[16px]! text-ink! bg-surface-2! border-0! shadow-[0_0_0_1px_#ffffff20]! focus:shadow-[0_0_0_1px_rgba(255,255,255,.4),0_0_0_4px_rgba(255,255,255,.07)]!',
    formButtonPrimary:
      'h-12! rounded-xl! bg-ink! bg-none! text-on-ink! text-[16px]! font-semibold! shadow-btn! hover:bg-white! after:hidden!',
    footer: 'bg-none! bg-transparent!',
    footerActionText: 'text-muted!',
    footerActionLink: 'font-semibold! text-ink! hover:text-white!',
  },
} as const;
