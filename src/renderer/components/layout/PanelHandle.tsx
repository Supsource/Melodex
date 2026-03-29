interface PanelHandleProps {
  orientation?: 'horizontal' | 'vertical';
}

export function PanelHandle({ orientation = 'horizontal' }: PanelHandleProps) {
  return <div className={`resize-handle ${orientation === 'vertical' ? 'resize-handle-vertical' : ''}`} />;
}
