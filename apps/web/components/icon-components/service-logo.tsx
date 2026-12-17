import Image from 'next/image';

/** Another company's logo, from public/logos. */
export function ServiceLogo({ name, size = 17 }: { name: string; size?: number }) {
  return <Image src={`/logos/${name}.svg`} alt="" width={size} height={size} />;
}
