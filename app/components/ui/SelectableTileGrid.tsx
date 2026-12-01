import React from "react";

export interface SelectableTileOption {
    value: string;
    label: React.ReactNode;
    sublabel?: React.ReactNode;
}

interface SelectableTileGridProps {
    options: SelectableTileOption[];
    value: string;
    onChange: (value: string) => void;
    ariaLabel?: string;
    className?: string;
}

/**
 * A grid of large, high-contrast tiles where exactly one can be selected.
 * Behaves like a radio group: click to select, selected tile is filled blue.
 */
export default function SelectableTileGrid({
    options,
    value,
    onChange,
    ariaLabel,
    className = "grid grid-cols-2 gap-3 sm:grid-cols-3",
}: SelectableTileGridProps) {
    return (
        <div role="radiogroup" aria-label={ariaLabel} className={className}>
            {options.map((option) => {
                const isSelected = value === option.value;
                return (
                    <button
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        key={option.value}
                        onClick={() => onChange(option.value)}
                        className={`flex flex-col items-start rounded-lg border-2 px-4 py-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-300 ${
                            isSelected
                                ? "border-blue-600 bg-blue-600 text-white shadow-md"
                                : "border-gray-300 bg-white text-gray-900 hover:border-blue-400 hover:bg-blue-50 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
                        }`}
                    >
                        <span className="w-full truncate text-lg font-bold">{option.label}</span>
                        {option.sublabel && (
                            <span className={`text-sm ${isSelected ? "text-blue-100" : "text-gray-600 dark:text-gray-300"}`}>
                                {option.sublabel}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
