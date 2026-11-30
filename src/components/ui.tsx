'use client';
import clsx from 'clsx';

export function cn(...args: any[]) {
  return clsx(args);
}

export function Badge({ children, color = 'gray' }: { children: React.ReactNode; color?: string }) {
  const colors: Record<string, string> = {
    green: 'bg-green-900 text-green-300 border-green-700',
    red: 'bg-red-900 text-red-300 border-red-700',
    yellow: 'bg-yellow-900 text-yellow-300 border-yellow-700',
    blue: 'bg-blue-900 text-blue-300 border-blue-700',
    purple: 'bg-purple-900 text-purple-300 border-purple-700',
    gray: 'bg-gray-800 text-gray-300 border-gray-600',
  };
  return (
    <span className={cn('inline-flex px-2 py-0.5 rounded text-xs font-medium border', colors[color] ?? colors.gray)}>
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('bg-gray-900 border border-gray-800 rounded-xl p-5', className)}>
      {children}
    </div>
  );
}

export function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <Card>
      <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">{label}</p>
      <p className={cn('text-2xl font-bold', color ?? 'text-white')}>{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
    </Card>
  );
}

export function Alert({ children, type = 'info' }: { children: React.ReactNode; type?: 'info' | 'warn' | 'error' | 'success' }) {
  const colors = {
    info: 'bg-blue-950 border-blue-800 text-blue-200',
    warn: 'bg-yellow-950 border-yellow-800 text-yellow-200',
    error: 'bg-red-950 border-red-800 text-red-200',
    success: 'bg-green-950 border-green-800 text-green-200',
  };
  return (
    <div className={cn('border rounded-lg px-4 py-3 text-sm', colors[type])}>
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center p-8">
      <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function Select({ value, onChange, options, className }: {
  value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[]; className?: string;
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className={cn('bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-indigo-500', className)}
    >
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Input({ value, onChange, placeholder, type = 'text', className, disabled }: {
  value: string | number; onChange: (v: string) => void;
  placeholder?: string; type?: string; className?: string; disabled?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      disabled={disabled}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className={cn('bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 placeholder-gray-600 disabled:opacity-50', className)}
    />
  );
}

export function Button({ children, onClick, variant = 'primary', disabled, className, size = 'md' }: {
  children: React.ReactNode; onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean; className?: string; size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    primary: 'bg-indigo-600 hover:bg-indigo-500 text-white',
    secondary: 'bg-gray-700 hover:bg-gray-600 text-white',
    danger: 'bg-red-700 hover:bg-red-600 text-white',
    ghost: 'bg-transparent hover:bg-gray-800 text-gray-300 border border-gray-700',
  };
  const sizes = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm', lg: 'px-6 py-3 text-base' };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn('rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed', variants[variant], sizes[size], className)}
    >
      {children}
    </button>
  );
}

export function Table({ headers, rows, className }: { headers: string[]; rows: React.ReactNode[][]; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full text-sm text-left">
        <thead>
          <tr className="border-b border-gray-800">
            {headers.map((h, i) => (
              <th key={i} className="px-3 py-2 text-xs text-gray-500 uppercase tracking-wider font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800/50">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-gray-800/30 transition-colors">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2.5 text-gray-300">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
