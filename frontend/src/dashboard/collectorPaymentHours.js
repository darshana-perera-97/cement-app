import { useEffect, useState } from 'react';
import { getApiBase } from '../apiBase';
import { isCollector } from '../auth';

export function paymentAwaitingOpenHoursApproval(row) {
  if (!row?.outsideOpenHours) return false;
  const status = String(row.approvalStatus ?? 'pending').trim().toLowerCase();
  return status !== 'approved';
}

export const OPEN_HOURS_APPROVAL_NOTICE =
  'This payment was marked outside collector open hours. It is waiting for admin approval and is not accepted until then.';

export function CollectorOpenHoursNote() {
  const [hours, setHours] = useState(null);

  useEffect(() => {
    if (!isCollector()) return undefined;
    let cancelled = false;
    fetch(`${getApiBase()}/api/collector-payment-hours`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object') setHours(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isCollector() || !hours?.enabled) return null;

  return (
    <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-amber-100" role="status">
      Collector open hours are {hours.start}–{hours.end}. A payment marked outside that time is sent to the admin
      for approval and is not accepted until then.
    </p>
  );
}
