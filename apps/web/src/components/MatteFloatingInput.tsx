import React, { forwardRef, useId, useState } from 'react';
import { motion } from 'motion/react';

interface MatteFloatingInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rightSlot?: React.ReactNode;
  helperText?: string;
  containerClassName?: string;
}

/**
 * Campo mate sin sombras ni iluminaciones.
 * Al enfocar o presionar teclas (`keydown`), la etiqueta sube linealmente
 * y la barra inferior cambia suavemente con `ease-linear`.
 */
export const MatteFloatingInput = forwardRef<HTMLInputElement, MatteFloatingInputProps>(
  function MatteFloatingInput(
    {
      label,
      value,
      onChange,
      onKeyDown,
      onFocus,
      onBlur,
      rightSlot,
      helperText,
      containerClassName = '',
      className = '',
      id,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id || generatedId;
    const [focused, setFocused] = useState(false);
    const [keyBeat, setKeyBeat] = useState(0);

    const floated = focused || value.length > 0;

    return (
      <div className={`w-full ${containerClassName}`}>
        <div
          className="relative rounded-xl px-3.5 pt-5 pb-2 transition-colors duration-150 df-linear"
          style={{
            backgroundColor: focused ? 'var(--df-surface-paper)' : 'var(--df-surface)',
          }}
        >
          <motion.label
            htmlFor={inputId}
            initial={false}
            animate={{
              y: floated ? -10 : 3,
              scale: floated ? 0.8 : 1,
              color: focused ? '#FF714E' : '#6B625B',
            }}
            transition={{ duration: 0.14, ease: 'linear' }}
            className="pointer-events-none absolute left-3.5 top-3.5 origin-left text-sm font-medium tracking-tight select-none"
          >
            {label}
          </motion.label>

          <div className="flex items-center gap-2">
            <input
              {...rest}
              ref={ref}
              id={inputId}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
              }}
              onKeyDown={(e) => {
                setKeyBeat((k) => k + 1);
                onKeyDown?.(e);
              }}
              className={`w-full bg-transparent text-[15px] font-medium text-[#362D29] outline-none placeholder:text-transparent font-tabular ${className}`}
            />
            {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
          </div>

          {/* Riel base mate */}
          <div
            className="absolute bottom-0 left-3 right-3 h-[1.5px] transition-colors duration-150 df-linear"
            style={{ backgroundColor: focused ? '#FF714E' : '#CFC7B8' }}
          />

          {/* Pulso mecanico lineal al presionar tecla (`keydown`) */}
          {focused ? (
            <motion.div
              key={keyBeat}
              initial={{ scaleX: 0.88, opacity: 0.6 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ duration: 0.11, ease: 'linear' }}
              className="absolute bottom-0 left-3 right-3 h-[2.5px] origin-left"
              style={{ backgroundColor: '#FF714E' }}
            />
          ) : null}
        </div>

        {helperText ? (
          <p className="mt-1 px-1 text-xs text-[#6B625B]">{helperText}</p>
        ) : null}
      </div>
    );
  },
);
