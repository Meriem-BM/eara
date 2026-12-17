const STYLE = 'input h-9.5! w-60 max-w-full rounded-[10px]! px-3! text-[14.5px]! font-semibold';

interface ControlProps {
  label: string;
  name: string;
  value: string;
  disabled: boolean;
}

export function TextInput({ label, name, value, disabled, max }: ControlProps & { max: number }) {
  return (
    <input
      name={name}
      required
      maxLength={max}
      defaultValue={value}
      disabled={disabled}
      className={STYLE}
      aria-label={label}
    />
  );
}

interface SelectProps extends ControlProps {
  options: readonly { value: string; label: string }[];
}

export function Select({ label, name, value, disabled, options }: SelectProps) {
  return (
    <select
      name={name}
      defaultValue={value}
      disabled={disabled}
      className={STYLE}
      aria-label={label}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
