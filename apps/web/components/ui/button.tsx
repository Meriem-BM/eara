import Link from 'next/link';
import type { ComponentProps } from 'react';

type Variant = 'ink' | 'white' | 'line' | 'quiet' | 'telegram';
type Size = 'large' | 'small';

interface Look {
  variant?: Variant | undefined;
  /** Small is for actions inside rows. */
  size?: Size | undefined;
}

const SIZES: Record<Size, string> = {
  large: 'btn',
  small: 'btn h-8.5 px-3.5 text-[13.5px]',
};

const look = ({ variant = 'ink', size = 'large' }: Look) => `${SIZES[size]} btn-${variant}`;

export function Button({
  variant,
  size,
  type = 'submit',
  ...rest
}: ComponentProps<'button'> & Look) {
  return <button type={type} className={look({ variant, size })} {...rest} />;
}

export function LinkButton({ variant, size, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Link className={look({ variant, size })} {...rest} />;
}

export function ExternalButton({ variant, size, children, ...rest }: ComponentProps<'a'> & Look) {
  return (
    <a target="_blank" rel="noreferrer" className={look({ variant, size })} {...rest}>
      {children}
    </a>
  );
}
