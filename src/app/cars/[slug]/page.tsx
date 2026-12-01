import { cache } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { BUSINESS } from '@/lib/business';
import { formatKM, formatPrice, parseImages } from '@/lib/helpers';
import CarDetailActions from '@/components/cars/CarDetailActions';

export const dynamic = 'force-dynamic';

type CarPageProps = {
  params: Promise<{ slug: string }>;
};

const getPublicCar = cache((slug: string) =>
  db.car.findFirst({
    where: {
      slug,
      active: true,
      OR: [{ status: null }, { status: 'available' }, { status: 'reserved' }],
    },
    select: {
      id: true,
      slug: true,
      name: true,
      brand: true,
      model: true,
      year: true,
      price: true,
      fuelType: true,
      transmission: true,
      kmDriven: true,
      ownerType: true,
      location: true,
      description: true,
      contactPhone: true,
      carNumber: true,
      color: true,
      insurance: true,
      rto: true,
      sunroof: true,
      finance: true,
      bodyType: true,
      images: true,
      status: true,
      active: true,
    },
  }),
);

function getDescription(car: NonNullable<Awaited<ReturnType<typeof getPublicCar>>>) {
  const availability = car.status === 'reserved' ? 'Currently reserved.' : 'Available to enquire about.';
  const details = `${car.year} ${car.brand} ${car.model}, ${formatKM(car.kmDriven)}, ${car.fuelType}, ${car.transmission}. ${availability}`;
  const description = [details, car.description.trim()].filter(Boolean).join(' ');
  return description.length > 160 ? `${description.slice(0, 157).trimEnd()}...` : description;
}

export async function generateMetadata({ params }: CarPageProps): Promise<Metadata> {
  const { slug } = await params;
  const car = await getPublicCar(slug);

  if (!car) {
    return {
      title: 'Car listing not found',
      robots: { index: false, follow: false },
    };
  }

  const images = parseImages(car.images);
  const title = `${car.year} ${car.brand} ${car.model} ${car.status === 'reserved' ? 'Reserved' : 'for Sale'} in Raipur`;
  const description = getDescription(car);
  const url = `/cars/${encodeURIComponent(car.slug)}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title,
      description,
      siteName: BUSINESS.dealerName,
      locale: 'en_IN',
      ...(images[0] ? { images: [images[0]] } : {}),
    },
    twitter: {
      card: images[0] ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(images[0] ? { images: [images[0]] } : {}),
    },
  };
}

export default async function CarPage({ params }: CarPageProps) {
  const { slug } = await params;
  const car = await getPublicCar(slug);

  if (!car) notFound();

  const nonce = (await headers()).get('x-nonce') || undefined;
  const images = parseImages(car.images);
  const carUrl = `https://saatvikcars.in/cars/${encodeURIComponent(car.slug)}`;
  const isReserved = car.status === 'reserved';
  const description = car.description.trim();
  const carJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Car',
    name: car.name,
    brand: { '@type': 'Brand', name: car.brand },
    model: car.model,
    vehicleModelDate: String(car.year),
    mileageFromOdometer: {
      '@type': 'QuantitativeValue',
      value: car.kmDriven,
      unitCode: 'KMT',
    },
    fuelType: car.fuelType,
    vehicleTransmission: car.transmission,
    ...(car.bodyType ? { bodyType: car.bodyType } : {}),
    ...(car.color ? { color: car.color } : {}),
    ...(description ? { description } : {}),
    ...(images.length ? { image: images } : {}),
    offers: {
      '@type': 'Offer',
      url: carUrl,
      priceCurrency: 'INR',
      price: String(car.price),
      availability: isReserved
        ? 'https://schema.org/LimitedAvailability'
        : 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/UsedCondition',
      seller: { '@type': 'AutoDealer', name: BUSINESS.dealerName },
    },
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://saatvikcars.in/' },
      { '@type': 'ListItem', position: 2, name: 'Used Cars', item: 'https://saatvikcars.in/#cars' },
      { '@type': 'ListItem', position: 3, name: car.name, item: carUrl },
    ],
  };

  const facts = [
    ['Year', String(car.year)],
    ['Fuel', car.fuelType],
    ['Transmission', car.transmission],
    ['Kilometres driven', formatKM(car.kmDriven)],
    ['Owner', car.ownerType],
    ['Body type', car.bodyType],
    ['Colour', car.color],
    ['Sunroof', car.sunroof],
    ['Insurance', car.insurance],
    ['RTO', car.rto],
    ['Registration', car.carNumber],
    ['Finance', car.finance],
    ['Location', car.location],
  ].filter(([, value]) => value.trim().length > 0);

  return (
    <main id="main-content" className="min-h-screen bg-[#0A0A0A] px-4 py-8 text-white sm:px-6 lg:px-8">
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(carJsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />

      <div className="mx-auto max-w-6xl">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-slate-400">
          <ol className="flex flex-wrap items-center gap-2">
            <li><Link href="/" className="hover:text-[#D7B56D]">Home</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href="/#cars" className="hover:text-[#D7B56D]">Used Cars</Link></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-slate-200">{car.name}</li>
          </ol>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.8fr)]">
          <section aria-label="Vehicle photos">
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-white/10 bg-[#111827]">
              {images[0] ? (
                <Image
                  src={images[0]}
                  alt={`${car.year} ${car.brand} ${car.model}`}
                  fill
                  preload
                  sizes="(max-width: 1024px) 100vw, 65vw"
                  className="object-cover"
                />
              ) : (
                <div className="grid h-full place-items-center text-sm text-slate-400">Photos coming soon</div>
              )}
            </div>
            {images.length > 1 && (
              <ul className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-5">
                {images.slice(1, 6).map((image, index) => (
                  <li key={`${image}-${index}`} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-[#111827]">
                    <Image
                      src={image}
                      alt={`${car.name} photo ${index + 2}`}
                      fill
                      loading="lazy"
                      sizes="(max-width: 640px) 25vw, 160px"
                      className="object-cover"
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <p className="text-sm font-medium text-[#D7B56D]">{car.brand}{car.location ? ` · ${car.location}` : ''}</p>
            <h1 className="mt-2 text-3xl font-bold leading-tight sm:text-4xl">{car.name}</h1>
            <p className="mt-4 text-3xl font-bold">{formatPrice(car.price)}</p>
            <p className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${isReserved ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'}`}>
              {isReserved ? 'Reserved — contact us to confirm availability' : 'Available — contact us to confirm'}
            </p>

            <CarDetailActions
              car={{ id: car.id, name: car.name, brand: car.brand, contactPhone: car.contactPhone }}
            />

            <h2 className="mt-8 text-lg font-semibold">Vehicle details</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {facts.map(([label, value]) => (
                <div key={label} className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-3">
                  <dt className="text-xs text-slate-400">{label}</dt>
                  <dd className="mt-1 text-sm font-medium text-white">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {description && (
          <section className="mt-10 max-w-3xl">
            <h2 className="text-xl font-semibold">About this car</h2>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-slate-300">{description}</p>
          </section>
        )}
      </div>
    </main>
  );
}
