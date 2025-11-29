import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

interface TooltipProps {
  text: string;
  position?: 'top' | 'bottom' | 'right' | 'left';
  children?: React.ReactNode;
}

export default function Tooltip({ text, position = 'top', children }: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const scrollY = window.scrollY;
      const scrollX = window.scrollX;
      
      let top = rect.top + scrollY;
      let left = rect.left + scrollX + rect.width / 2;

      if (position === 'top') top -= 10;
      if (position === 'bottom') top += rect.height + 10;
      if (position === 'right') { left += rect.width / 2 + 10; top += rect.height / 2; }
      if (position === 'left') { left -= rect.width / 2 + 10; top += rect.height / 2; }

      setCoords({ top, left });
      setIsVisible(true);
    }
  };

  const handleMouseLeave = () => setIsVisible(false);

  const portalRoot = document.getElementById('tooltip-portal');

  const tooltipContent = (
    <div 
      className="fixed z-[99999] w-48 p-3 bg-[#181a20] text-white text-[11px] leading-tight rounded-lg shadow-xl shadow-black border border-gray-700 text-center font-sans tracking-wide pointer-events-none transition-opacity duration-200"
      style={{ 
        top: coords.top, 
        left: coords.left, 
        transform: `translate(${position === 'left' || position === 'right' ? '0, -50%' : '-50%, 0'}) translate(${position === 'top' ? '0, -100%' : ''})`,
        opacity: isVisible ? 1 : 0
      }}
    >
      {text}
      {/* Ok İşareti */}
      <div 
        className="absolute w-2 h-2 bg-[#181a20] border-r border-b border-gray-700 rotate-45 z-[-1]"
        style={{
          ...(position === 'top' && { bottom: '-5px', left: '50%', marginLeft: '-4px' }),
          ...(position === 'bottom' && { top: '-5px', left: '50%', marginLeft: '-4px', transform: 'rotate(225deg)' }),
          ...(position === 'right' && { left: '-5px', top: '50%', marginTop: '-4px', transform: 'rotate(135deg)' }),
          ...(position === 'left' && { right: '-5px', top: '50%', marginTop: '-4px', transform: 'rotate(-45deg)' }),
        }}
      ></div>
    </div>
  );

  return (
    <>
      <div 
        ref={triggerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className="inline-flex items-center ml-1 align-middle cursor-help"
      >
        {children ? children : <Info size={14} className="text-gray-400 hover:text-white transition-colors opacity-70 hover:opacity-100" />}
      </div>
      {portalRoot && createPortal(tooltipContent, portalRoot)}
    </>
  );
}