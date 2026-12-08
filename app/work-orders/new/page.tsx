'use client';
import Link from 'next/link';
import WorkOrderForm from '@/components/WorkOrderForm';

// The office starting a ticket from scratch: a day that never got a ticket,
// a paper ticket to key in, a correction. The full form, every field open.
export default function OfficeNewTicketPage() {
  return (
    <div>
      <Link href="/work-orders" className="text-sm text-brand-700 hover:underline">← Tickets</Link>
      <h1 className="text-2xl font-semibold mt-2 mb-1">New ticket</h1>
      <p className="text-sm text-gray-500 mb-4">
        Pick the job, fill in the day, and save. It gets the job&apos;s ticket number when it&apos;s saved.
      </p>
      <WorkOrderForm workOrder={null} canApprove />
    </div>
  );
}
