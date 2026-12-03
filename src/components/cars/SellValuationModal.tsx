'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Car,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageCircle,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { useStore } from '@/lib/store';
import { formatPrice } from '@/lib/helpers';
import { estimateCarValue } from '@/lib/valuation';
import {
  ALL_BRANDS,
  BUSINESS,
  FUEL_TYPES,
  TRANSMISSIONS,
} from '@/lib/business';

const YEARS = Array.from({ length: 17 }, (_, index) => 2026 - index);
const PHONE_RE = /^[6-9]\d{9}$/;
const MAX_PHOTOS = 10;
const STEP_LABELS = ['Car details', 'Contact'] as const;

export default function SellValuationModal() {
  const { sellValuationOpen, setSellValuationOpen } = useStore();
  const [step, setStep] = useState<1 | 2>(1);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [transmission, setTransmission] = useState('');
  const [kmDriven, setKmDriven] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const id = useId();
  const idBrand = `${id}-brand`;
  const idModel = `${id}-model`;
  const idYear = `${id}-year`;
  const idFuel = `${id}-fuel`;
  const idTransmission = `${id}-transmission`;
  const idKm = `${id}-km`;
  const idName = `${id}-name`;
  const idPhone = `${id}-phone`;
  const idPhotos = `${id}-photos`;

  const estimate = useMemo(() => {
    if (!brand || !model.trim() || !year || !kmDriven) return null;
    const km = Number(kmDriven);
    if (!Number.isFinite(km) || km < 0 || km > 1_000_000) return null;
    return estimateCarValue({
      brand,
      model: model.trim(),
      year: Number(year),
      fuelType,
      kmDriven: km,
      condition: 'Good',
    });
  }, [brand, model, year, fuelType, kmDriven]);

  useEffect(() => {
    if (!sellValuationOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [sellValuationOpen]);

  const resetState = useCallback(() => {
    setStep(1);
    setSubmitted(false);
    setLoading(false);
    setBrand('');
    setModel('');
    setYear('');
    setFuelType('');
    setTransmission('');
    setKmDriven('');
    setPhotos([]);
    setCustomerName('');
    setPhone('');
  }, []);

  const handleClose = useCallback(() => {
    if (loading) return;
    setSellValuationOpen(false);
    window.setTimeout(resetState, 260);
  }, [loading, resetState, setSellValuationOpen]);

  const handleOverlayClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget && !loading) handleClose();
    },
    [handleClose, loading]
  );

  useEffect(() => {
    if (!sellValuationOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) handleClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose, loading, sellValuationOpen]);

  const canContinue = Boolean(
    brand &&
      model.trim() &&
      year &&
      kmDriven &&
      Number.isFinite(Number(kmDriven)) &&
      Number(kmDriven) >= 0 &&
      Number(kmDriven) <= 1_000_000
  );

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files?.length) return;
      const imageFiles = Array.from(files).filter((file) =>
        file.type.startsWith('image/')
      );
      const remaining = Math.max(0, 10 - photos.length);
      const added = imageFiles.slice(0, remaining);

      if (imageFiles.length < files.length) {
        toast.message('Non-image files were skipped.');
      }
      if (imageFiles.length > remaining) {
        toast.error('You can add up to 10 photos.');
      }
      if (added.length) setPhotos((current) => [...current, ...added]);
    },
    [photos.length]
  );

  const removePhoto = useCallback((index: number) => {
    setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }, []);

  const handleContinue = useCallback(() => {
    if (!brand) {
      toast.error('Please select a car brand.');
      return;
    }
    if (!model.trim()) {
      toast.error('Please enter the car model.');
      return;
    }
    if (!year) {
      toast.error('Please select the year.');
      return;
    }
    const km = Number(kmDriven);
    if (!Number.isFinite(km) || km < 0 || km > 1_000_000) {
      toast.error('Please enter valid kilometres driven (0–10,00,000).');
      return;
    }
    setStep(2);
  }, [brand, kmDriven, model, year]);

  const handleSubmit = useCallback(async () => {
    if (customerName.trim().length < 2) {
      toast.error('Please enter your name (at least 2 characters).');
      return;
    }
    const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
    if (!PHONE_RE.test(normalizedPhone)) {
      toast.error('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!estimate) {
      toast.error('Please go back and complete the car details.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/sell-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          phone: normalizedPhone,
          brand,
          model: model.trim(),
          year: Number(year),
          fuelType,
          transmission,
          kmDriven: Number(kmDriven),
          condition: 'Good',
          photos: photos.map((photo) => photo.name),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMessage =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : 'Submission failed. Please try again.';
        throw new Error(errorMessage);
      }

      setSubmitted(true);
      toast.success('Valuation request submitted!');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Submission failed.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    brand,
    customerName,
    estimate,
    fuelType,
    kmDriven,
    model,
    photos,
    phone,
    transmission,
    year,
  ]);

  const handleBrowseCars = useCallback(() => {
    handleClose();
    window.setTimeout(() => {
      document.getElementById('cars')?.scrollIntoView({ behavior: 'smooth' });
    }, 280);
  }, [handleClose]);

  const waLink = useMemo(() => {
    const digits = BUSINESS.primaryPhone.replace(/\D/g, '');
    const message = `Hi, I just submitted a valuation request for my ${brand} ${model.trim()}. Estimated value: ${estimate ? formatPrice(estimate) : 'TBD'}.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  }, [brand, estimate, model]);

  const slideVariants = {
    enter: { x: 32, opacity: 0 },
    center: { x: 0, opacity: 1 },
    exit: { x: -32, opacity: 0 },
  };

  return (
    <AnimatePresence>
      {sellValuationOpen ? (
        <motion.div
          key="sell-valuation-overlay"
          className="fixed inset-0 z-[100] flex items-stretch justify-center bg-black/75 backdrop-blur-md sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={handleOverlayClick}
          role="dialog"
          aria-modal="true"
          aria-label="Sell or trade your car"
        >
          <motion.div
            className="relative flex w-full max-w-2xl flex-col overflow-hidden border border-white/10 bg-[#0A0A0A] shadow-2xl shadow-black/60 sm:max-h-[92vh] sm:rounded-2xl"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 26, stiffness: 280 }}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#D7B56D]/60 to-transparent" />

            {submitted ? (
              <SuccessView
                name={customerName.trim()}
                estimate={estimate}
                brand={brand}
                model={model.trim()}
                waLink={waLink}
                onClose={handleClose}
                onBrowseCars={handleBrowseCars}
              />
            ) : (
              <>
                <div className="relative shrink-0 border-b border-white/[0.06] px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={loading}
                    aria-label="Close dialog"
                    className="absolute right-4 top-4 z-10 grid h-8 w-8 place-items-center rounded-full bg-white/[0.04] text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="mb-3 flex items-center gap-3 pr-8">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#D7B56D]/10 ring-1 ring-[#D7B56D]/30">
                      <Car className="h-5 w-5 text-[#D7B56D]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">
                        Sell / Trade Your Car
                      </h2>
                      <p className="text-xs text-slate-400 sm:text-sm">
                        Get a quick estimate in 2 steps
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {STEP_LABELS.map((label, index) => {
                      const stepNumber = (index + 1) as 1 | 2;
                      const isCurrent = step === stepNumber;
                      const isDone = step > stepNumber;
                      return (
                        <div
                          key={label}
                          className="flex flex-1 items-center gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                                isCurrent
                                  ? 'bg-[#D7B56D] text-[#0A0A0A]'
                                  : isDone
                                    ? 'bg-[#D7B56D]/20 text-[#D7B56D]'
                                    : 'bg-white/[0.05] text-slate-500'
                              }`}
                            >
                              {isDone ? (
                                <Check className="h-3.5 w-3.5" strokeWidth={3} />
                              ) : (
                                stepNumber
                              )}
                            </div>
                            <span
                              className={`hidden text-xs font-medium sm:inline ${
                                isCurrent
                                  ? 'text-white'
                                  : isDone
                                    ? 'text-slate-300'
                                    : 'text-slate-500'
                              }`}
                            >
                              {label}
                            </span>
                          </div>
                          {index < STEP_LABELS.length - 1 ? (
                            <div
                              className={`h-px flex-1 ${
                                isDone ? 'bg-[#D7B56D]/40' : 'bg-white/[0.08]'
                              }`}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500 sm:hidden">
                    Step {step} of 2 · {STEP_LABELS[step - 1]}
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
                  <AnimatePresence mode="wait" custom={1}>
                    {step === 1 ? (
                      <motion.div
                        key="car-details"
                        variants={slideVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="space-y-5"
                      >
                        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idBrand} className="text-sm text-slate-200">
                              Brand <RequiredMark />
                            </Label>
                            <Select value={brand} onValueChange={setBrand}>
                              <SelectTrigger
                                id={idBrand}
                                className="h-11 w-full border-white/[0.08] bg-white/[0.03] text-sm text-white data-[placeholder]:text-slate-500"
                              >
                                <SelectValue placeholder="Select brand" />
                              </SelectTrigger>
                              <SelectContent className="z-[200] max-h-72 border-white/10 bg-[#0f172a] text-slate-200">
                                {ALL_BRANDS.map((item) => (
                                  <SelectItem key={item} value={item}>
                                    {item}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idModel} className="text-sm text-slate-200">
                              Model <RequiredMark />
                            </Label>
                            <Input
                              id={idModel}
                              placeholder="e.g. Swift VXi"
                              value={model}
                              onChange={(event) => setModel(event.target.value)}
                              className="h-11 border-white/[0.08] bg-white/[0.03] text-white placeholder:text-slate-500"
                            />
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idYear} className="text-sm text-slate-200">
                              Year <RequiredMark />
                            </Label>
                            <Select value={year} onValueChange={setYear}>
                              <SelectTrigger
                                id={idYear}
                                className="h-11 w-full border-white/[0.08] bg-white/[0.03] text-sm text-white data-[placeholder]:text-slate-500"
                              >
                                <SelectValue placeholder="Select year" />
                              </SelectTrigger>
                              <SelectContent className="z-[200] max-h-72 border-white/10 bg-[#0f172a] text-slate-200">
                                {YEARS.map((item) => (
                                  <SelectItem key={item} value={String(item)}>
                                    {item}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idFuel} className="text-sm text-slate-200">
                              Fuel type{' '}
                              <span className="text-xs font-normal text-slate-500">
                                (optional)
                              </span>
                            </Label>
                            <Select value={fuelType} onValueChange={setFuelType}>
                              <SelectTrigger
                                id={idFuel}
                                className="h-11 w-full border-white/[0.08] bg-white/[0.03] text-sm text-white data-[placeholder]:text-slate-500"
                              >
                                <SelectValue placeholder="Select fuel type" />
                              </SelectTrigger>
                              <SelectContent className="z-[200] max-h-72 border-white/10 bg-[#0f172a] text-slate-200">
                                {FUEL_TYPES.map((item) => (
                                  <SelectItem key={item} value={item}>
                                    {item}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label
                              htmlFor={idTransmission}
                              className="text-sm text-slate-200"
                            >
                              Transmission{' '}
                              <span className="text-xs font-normal text-slate-500">
                                (optional)
                              </span>
                            </Label>
                            <Select
                              value={transmission}
                              onValueChange={setTransmission}
                            >
                              <SelectTrigger
                                id={idTransmission}
                                className="h-11 w-full border-white/[0.08] bg-white/[0.03] text-sm text-white data-[placeholder]:text-slate-500"
                              >
                                <SelectValue placeholder="Select transmission" />
                              </SelectTrigger>
                              <SelectContent className="z-[200] max-h-72 border-white/10 bg-[#0f172a] text-slate-200">
                                {TRANSMISSIONS.map((item) => (
                                  <SelectItem key={item} value={item}>
                                    {item}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idKm} className="text-sm text-slate-200">
                              Kilometres driven <RequiredMark />
                            </Label>
                            <Input
                              id={idKm}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={1_000_000}
                              placeholder="e.g. 45000"
                              value={kmDriven}
                              onChange={(event) => setKmDriven(event.target.value)}
                              className="h-11 border-white/[0.08] bg-white/[0.03] text-white placeholder:text-slate-500"
                            />
                          </div>
                        </div>
                        <EstimateBox estimate={estimate} />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="contact"
                        variants={slideVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="space-y-5"
                      >
                        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm text-slate-400">Estimated value</span>
                            <span className="text-lg font-bold text-[#D7B56D]">
                              {estimate ? formatPrice(estimate) : '-'}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-medium text-white">
                            {brand} {model} ({year})
                          </p>
                          <p className="text-xs text-slate-400">
                            {Number(kmDriven).toLocaleString('en-IN')} km
                          </p>
                          {(fuelType || transmission) && (
                            <p className="text-xs text-slate-400">
                              {[fuelType, transmission].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label
                            className="text-sm text-slate-200"
                          >
                            Car photos{' '}
                            <span className="text-xs font-normal text-slate-500">
                              (optional)
                            </span>
                          </Label>
                          <input
                            ref={fileInputRef}
                            id={idPhotos}
                            type="file"
                            accept="image/*"
                            multiple
                            capture="environment"
                            onChange={(event) => {
                              handleFiles(event.target.files);
                              event.target.value = '';
                            }}
                            className="sr-only"
                            aria-hidden="true"
                            tabIndex={-1}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={photos.length >= MAX_PHOTOS}
                            aria-label="Add car photos"
                            aria-describedby={`${idPhotos}-hint`}
                            className="h-11 w-full justify-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-slate-200 hover:bg-white/[0.06] disabled:opacity-50"
                          >
                            <Camera className="h-4 w-4 text-[#D7B56D]" />
                            Add photos
                            {photos.length > 0 && ` (${photos.length}/${MAX_PHOTOS})`}
                          </Button>
                          <p
                            id={`${idPhotos}-hint`}
                            className="text-xs text-slate-500"
                          >
                            Photo names are saved with your request. We&apos;ll
                            ask you to share the images if needed.
                          </p>
                          {photos.length > 0 && (
                            <ul className="space-y-2">
                              {photos.map((photo, index) => (
                                <li
                                  key={`${photo.name}-${index}`}
                                  className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2 text-sm text-slate-300"
                                >
                                  <span className="min-w-0 truncate">
                                    {photo.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removePhoto(index)}
                                    aria-label={`Remove ${photo.name}`}
                                    className="shrink-0 text-slate-400 hover:text-white"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idName} className="text-sm text-slate-200">
                              Name <RequiredMark />
                            </Label>
                            <Input
                              id={idName}
                              autoComplete="name"
                              placeholder="Your name"
                              value={customerName}
                              onChange={(event) => setCustomerName(event.target.value)}
                              className="h-11 border-white/[0.08] bg-white/[0.03] text-white placeholder:text-slate-500"
                            />
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <Label htmlFor={idPhone} className="text-sm text-slate-200">
                              Mobile number <RequiredMark />
                            </Label>
                            <Input
                              id={idPhone}
                              type="tel"
                              inputMode="numeric"
                              autoComplete="tel"
                              maxLength={10}
                              placeholder="10-digit mobile"
                              value={phone}
                              onChange={(event) => setPhone(event.target.value)}
                              className="h-11 border-white/[0.08] bg-white/[0.03] text-white placeholder:text-slate-500"
                            />
                          </div>
                        </div>
                        <p className="text-sm text-slate-400">
                          Share your number and our team will call within 24 hours.
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex shrink-0 items-center gap-3 border-t border-white/[0.06] bg-[#0A0A0A] px-5 py-4 sm:px-6">
                  {step === 2 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setStep(1)}
                      disabled={loading}
                      className="h-11 gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Back
                    </Button>
                  ) : null}
                  {step === 1 ? (
                    <Button
                      type="button"
                      onClick={handleContinue}
                      disabled={loading || !canContinue}
                      className="ml-auto h-11 gap-1.5 rounded-xl bg-[#D7B56D] px-5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#E7C77B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Continue
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmit}
                      disabled={loading}
                      className="ml-auto h-11 gap-2 rounded-xl bg-[#D7B56D] px-5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#E7C77B] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" strokeWidth={3} />
                          Request valuation
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function RequiredMark() {
  return <span className="text-[#D7B56D]">*</span>;
}

function EstimateBox({ estimate }: { estimate: number | null }) {
  return (
    <motion.div
      layout
      className={`rounded-xl border px-4 py-3.5 ${
        estimate
          ? 'border-[#D7B56D]/30 bg-[#D7B56D]/[0.06]'
          : 'border-white/[0.06] bg-white/[0.02]'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/[0.04]">
          <TrendingUp
            className={`h-5 w-5 ${estimate ? 'text-[#D7B56D]' : 'text-slate-500'}`}
          />
        </div>
        <div>
          {estimate ? (
            <>
              <p className="text-xs text-slate-400">Estimated value</p>
              <p className="text-2xl font-bold text-[#D7B56D]">
                {formatPrice(estimate)}
              </p>
              <p className="text-xs text-slate-500">
                Final offer confirmed after inspection.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-300">
                Instant price estimate
              </p>
              <p className="text-xs text-slate-500">
                Add your car details to see an estimate.
              </p>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

interface SuccessViewProps {
  name: string;
  estimate: number | null;
  brand: string;
  model: string;
  waLink: string;
  onClose: () => void;
  onBrowseCars: () => void;
}

function SuccessView({
  name,
  estimate,
  brand,
  model,
  waLink,
  onClose,
  onBrowseCars,
}: SuccessViewProps) {
  return (
    <motion.div
      className="flex flex-col items-center px-5 pb-8 pt-10 text-center sm:px-8 sm:pt-12"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      <motion.div
        className="mb-5 grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 ring-1 ring-emerald-500/40"
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', damping: 12, stiffness: 200, delay: 0.05 }}
      >
        <CheckCircle2 className="h-9 w-9 text-emerald-400" strokeWidth={2.5} />
      </motion.div>
      <h3 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
        Thank you{name ? `, ${name}` : ''}!
      </h3>
      <p className="mt-1.5 text-sm text-slate-400">
        Your valuation request has been received.
      </p>
      <div className="mt-5 w-full max-w-sm rounded-xl border border-[#D7B56D]/30 bg-[#D7B56D]/[0.06] px-4 py-4">
        <p className="text-xs text-slate-400">Estimated value</p>
        <p className="mt-1 text-3xl font-bold text-[#D7B56D]">
          {estimate ? formatPrice(estimate) : '-'}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {brand} {model}
        </p>
      </div>
      <p className="mt-4 max-w-sm text-sm text-slate-400">
        Our team will call you within 24 hours with a final offer.
      </p>
      <div className="mt-6 flex w-full max-w-sm flex-col gap-2.5">
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-semibold text-[#0A0A0A] transition-colors hover:bg-[#1ebe57]"
        >
          <MessageCircle className="h-4 w-4" />
          Chat on WhatsApp
        </a>
        <Button
          type="button"
          onClick={onBrowseCars}
          className="h-11 w-full gap-2 rounded-xl bg-[#D7B56D] px-5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#E7C77B]"
        >
          <Car className="h-4 w-4" />
          Browse cars to buy
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] text-sm font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
        >
          Close
        </Button>
      </div>
    </motion.div>
  );
}
