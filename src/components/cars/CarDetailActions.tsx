'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { getCallLink, getWhatsAppLink } from '@/lib/helpers';
import { BUSINESS } from '@/lib/business';

const TestDriveModal = dynamic(() => import('./TestDriveModal'), { ssr: false });

type CarDetailActionsProps = {
  car: { id: string; name: string; brand: string; contactPhone: string };
};

export default function CarDetailActions({ car }: CarDetailActionsProps) {
  const [testDriveOpen, setTestDriveOpen] = useState(false);
  const phone = car.contactPhone || BUSINESS.primaryPhone;

  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      <a
        href={getCallLink(phone)}
        className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#D7B56D] px-4 text-sm font-semibold text-[#0A0A0A] hover:bg-[#E7C77B]"
      >
        Call Saatvik Cars
      </a>
      <a
        href={getWhatsAppLink(phone, car.name)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-12 items-center justify-center rounded-lg bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-600"
      >
        WhatsApp
      </a>
      <button
        type="button"
        onClick={() => setTestDriveOpen(true)}
        className="rounded-lg border border-white/15 px-4 py-3 text-sm font-semibold text-white hover:border-[#D7B56D]/50 hover:text-[#D7B56D] sm:col-span-2"
      >
        Request a test drive
      </button>
      {testDriveOpen && (
        <TestDriveModal
          car={{ id: car.id, name: car.name, brand: car.brand }}
          onClose={() => setTestDriveOpen(false)}
        />
      )}
    </div>
  );
}
