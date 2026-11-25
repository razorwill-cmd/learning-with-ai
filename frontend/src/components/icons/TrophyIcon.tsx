import React from 'react';

export const TrophyIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    className={className} 
    fill="none" 
    viewBox="0 0 24 24" 
    stroke="currentColor" 
    strokeWidth={1.5}>
    <path 
        strokeLinecap="round" 
        strokeLinejoin="round" 
        d="M16.5 8.25V6a2.25 2.25 0 00-2.25-2.25H9.75A2.25 2.25 0 007.5 6v2.25m5.002 11.06a4.5 4.5 0 01-8.014 0l-1.12-5.018a.75.75 0 01.34-1.01l4.5-2.498a.75.75 0 01.832 0l4.5 2.498a.75.75 0 01.34 1.01l-1.12 5.018z" 
    />
     <path 
        strokeLinecap="round" 
        strokeLinejoin="round" 
        d="M21 12.75h-2.25m-14.25 0H2.25"
    />
</svg>
);