// Each page names itself in the browser tab and history: "Alerts · 479 open — FleetPulse"
import { useEffect } from 'react';

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} — FleetPulse` : 'FleetPulse';
  }, [title]);
}
