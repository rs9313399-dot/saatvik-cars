import type { Car } from '@/lib/types';
import { formatKM, formatPrice, parseImages } from '@/lib/helpers';

export type CarShareInput = Pick<
  Car,
  | 'name'
  | 'year'
  | 'price'
  | 'fuelType'
  | 'transmission'
  | 'kmDriven'
  | 'ownerType'
  | 'rto'
  | 'insurance'
  | 'location'
  | 'contactPhone'
  | 'images'
>;

export function buildCarShareText(car: CarShareInput): string {
  const lines = [
    '*Saatvik Cars*',
    '',
    `*${car.year} ${car.name}*`,
    '',
    `Price: ${formatPrice(car.price)}`,
    `Fuel / Transmission: ${car.fuelType} | ${car.transmission}`,
    `Kilometers Driven: ${formatKM(car.kmDriven)}`,
    `Ownership: ${car.ownerType}`,
  ];

  if (car.rto.trim()) lines.push(`RTO: ${car.rto}`);
  if (car.insurance.trim()) lines.push(`Insurance: ${car.insurance}`);
  if (car.location.trim()) lines.push(`Location: ${car.location}`);

  lines.push(
    '',
    'Full details and photos:',
    'https://saatvik-cars.vercel.app/',
  );
  if (car.contactPhone.trim()) lines.push('', `Contact: ${car.contactPhone}`);

  return lines.join('\n');
}

export async function shareCarToWhatsApp(
  car: CarShareInput,
): Promise<'shared' | 'fallback' | 'cancelled'> {
  const text = buildCarShareText(car);
  const imageUrls = parseImages(car.images).slice(0, 5);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const files: File[] = [];

      for (const [index, imageUrl] of imageUrls.entries()) {
        try {
          const response = await fetch(imageUrl);
          if (!response.ok) continue;

          const blob = await response.blob();
          files.push(new File([blob], `car-${index + 1}.jpg`, {
            type: blob.type || 'image/jpeg',
          }));
        } catch {
          // Skip images that cannot be fetched or converted to files.
        }
      }

      if (
        files.length > 0
        && typeof navigator.canShare === 'function'
        && navigator.canShare({ files })
      ) {
        await navigator.share({ text, files });
      } else {
        await navigator.share({ text });
      }

      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  window.open(
    `https://wa.me/?text=${encodeURIComponent(text)}`,
    '_blank',
    'noopener,noreferrer',
  );
  return 'fallback';
}
