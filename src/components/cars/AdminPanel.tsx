'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Car, Trash2, Edit3, Plus,
  Loader2, Search, RefreshCw, ToggleLeft, ToggleRight,
  MapPin, Fuel, Gauge, Calendar, Phone, ChevronDown, ChevronUp,
  ArrowLeft, Save, Share2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import AdminDashboard from '@/components/cars/AdminDashboard';
import AdminLeads from '@/components/cars/AdminLeads';
import { useStore } from '@/lib/store';
import {
  bulkUpdateCarStatus, createCar, deleteCar, fetchCarStatusHistory, fetchCars,
  toggleCarActive, updateCar, uploadImages,
} from '@/lib/api';
import type { Car as CarType, CarStatus, CarStatusHistoryEntry } from '@/lib/types';
import { formatPrice, formatKM, formatEMI, calcEMI, parseImages, getTagLabel, getTagColor } from '@/lib/helpers';
import { getCarStatus, MAX_CAR_IMAGE_SIZE_BYTES, MAX_CAR_IMAGES } from '@/lib/inventory';
import { BUSINESS } from '@/lib/business';
import { shareCarToWhatsApp } from '@/lib/whatsappShare';
import { toast } from 'sonner';

const CHAMPAGNE = '#D7B56D';

const BRANDS = [
  'Maruti Suzuki', 'Hyundai', 'Tata', 'Honda', 'Toyota',
  'Mahindra', 'Kia', 'Volkswagen', 'Skoda', 'BMW',
  'Mercedes-Benz', 'Audi', 'Renault', 'Nissan', 'Ford',
  'MG', 'Jeep', 'Volvo', 'Land Rover', 'Jaguar',
];

const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric'];
const TRANSMISSIONS = ['Manual', 'Automatic'];
const OWNER_TYPES = ['1st Owner', '2nd Owner', '3rd Owner'];
const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: CURRENT_YEAR - 1990 + 1 }, (_, i) => String(CURRENT_YEAR - i));

type ViewMode = 'dashboard' | 'list' | 'leads' | 'edit' | 'add';

interface EditForm {
  id?: string;
  name: string;
  brand: string;
  model: string;
  year: string;
  price: string;
  fuelType: string;
  transmission: string;
  kmDriven: string;
  ownerType: string;
  location: string;
  description: string;
  tags: string;
  contactPhone: string;
  carNumber: string;
  color: string;
  insurance: string;
  rto: string;
  sunroof: string;
  finance: string;
  bodyType: string;
  active: boolean;
  status: CarStatus;
}

interface ImageItem {
  id: string;
  src: string;
  file?: File;
}

const emptyForm: EditForm = {
  name: '', brand: '', model: '', year: String(CURRENT_YEAR), price: '',
  fuelType: 'Petrol', transmission: 'Manual', kmDriven: '',
  ownerType: '1st Owner', location: '', description: '',
  tags: '', contactPhone: '', carNumber: '', color: '', insurance: '',
  rto: '', sunroof: 'No', finance: '', bodyType: '',
  active: false, status: 'archived',
};

export default function AdminPanel() {
  const { adminPanelOpen, setAdminPanelOpen, setSellModalOpen, isAdmin, carListVersion, bumpCarListVersion } = useStore();
  const [cars, setCars] = useState<CarType[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('dashboard');
  const [editForm, setEditForm] = useState<EditForm>(emptyForm);
  const [imageItems, setImageItems] = useState<ImageItem[]>([]);
  const [statusHistory, setStatusHistory] = useState<CarStatusHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [selectedCarIds, setSelectedCarIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | CarStatus>('all');
  const [bulkStatus, setBulkStatus] = useState<Exclude<CarStatus, 'sold'>>('archived');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const imagePreviewUrls = useRef(new Set<string>());

  const clearImagePreviews = () => {
    imagePreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    imagePreviewUrls.current.clear();
  };

  useEffect(() => () => {
    imagePreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const loadCars = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchCars({ all: true });
      const parsedCars = result.cars.map((car) => ({
        ...car,
        images: typeof car.images === 'string' ? parseImages(car.images) : car.images,
      }));
      setCars(parsedCars as CarType[]);
    } catch (err) {
      toast.error('Failed to load cars');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminPanelOpen && isAdmin) {
      loadCars();
      setViewMode('dashboard');
    }
  }, [adminPanelOpen, isAdmin, loadCars, carListVersion]);

  const handleClose = () => {
    setAdminPanelOpen(false);
    setViewMode('dashboard');
    setEditForm(emptyForm);
    setImageItems([]);
    clearImagePreviews();
    setSelectedCarIds([]);
    setDeleteConfirm(null);
  };

  const handleToggleActive = async (id: string, currentActive: boolean) => {
    try {
      await toggleCarActive(id, !currentActive);
      setCars((prev) => prev.map((c) => c.id === id ? {
        ...c,
        active: !currentActive,
        status: currentActive ? 'archived' : 'available',
      } : c));
      bumpCarListVersion();
      toast.success(currentActive ? 'Car archived' : 'Car made available');
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCar(id);
      setCars((prev) => prev.map((car) => car.id === id
        ? { ...car, active: false, status: 'archived' }
        : car));
      bumpCarListVersion();
      setDeleteConfirm(null);
      toast.success('Car archived');
    } catch {
      toast.error('Failed to delete car');
    }
  };

  const loadStatusHistory = async (id: string) => {
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      setStatusHistory(await fetchCarStatusHistory(id));
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleEdit = (car: CarType) => {
    const images = typeof car.images === 'string' ? parseImages(car.images) : car.images;
    clearImagePreviews();
    setImageItems(images.map((src, index) => ({ id: `saved-${index}-${src}`, src })));
    setStatusHistory([]);
    void loadStatusHistory(car.id);
    setEditForm({
      id: car.id,
      name: car.name,
      brand: car.brand,
      model: car.model,
      year: String(car.year),
      price: String(car.price),
      fuelType: car.fuelType,
      transmission: car.transmission,
      kmDriven: String(car.kmDriven),
      ownerType: car.ownerType,
      location: car.location,
      description: car.description,
      tags: car.tags,
      contactPhone: car.contactPhone,
      carNumber: car.carNumber || '',
      color: car.color || '',
      insurance: car.insurance || '',
      rto: car.rto || '',
      sunroof: car.sunroof || 'No',
      finance: car.finance || '',
      bodyType: car.bodyType || '',
      active: car.active,
      status: car.status ?? (car.active ? 'available' : 'archived'),
    });
    setViewMode('edit');
  };

  const handleAdd = () => {
    clearImagePreviews();
    setImageItems([]);
    setStatusHistory([]);
    setHistoryError(false);
    setEditForm(emptyForm);
    setViewMode('add');
  };

  const handleImageSelection = (files: FileList | null) => {
    if (!files?.length) return;
    const remaining = MAX_CAR_IMAGES - imageItems.length;
    const selected = Array.from(files);
    if (selected.length > remaining) {
      toast.error(`A vehicle can have at most ${MAX_CAR_IMAGES} photos.`);
    }

    const valid = selected.slice(0, remaining).filter((file) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast.error(`${file.name}: use JPEG, PNG, or WebP images.`);
        return false;
      }
      if (file.size < 1 || file.size > MAX_CAR_IMAGE_SIZE_BYTES) {
        toast.error(`${file.name}: each image must be no larger than 8 MB.`);
        return false;
      }
      return true;
    });

    setImageItems((current) => [
      ...current,
      ...valid.map((file) => {
        const src = URL.createObjectURL(file);
        imagePreviewUrls.current.add(src);
        return { id: `pending-${crypto.randomUUID()}`, src, file };
      }),
    ]);
  };

  const handleRemoveImage = (image: ImageItem) => {
    if (image.file) {
      URL.revokeObjectURL(image.src);
      imagePreviewUrls.current.delete(image.src);
    }
    setImageItems((current) => current.filter((item) => item.id !== image.id));
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    setImageItems((current) => {
      const destination = index + direction;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  };

  const handleBulkStatus = async () => {
    if (selectedCarIds.length === 0) return;
    setBulkSaving(true);
    try {
      const result = await bulkUpdateCarStatus(selectedCarIds, bulkStatus);
      setCars((current) => current.map((car) => selectedCarIds.includes(car.id)
        ? { ...car, status: result.status, active: result.status === 'available' || result.status === 'reserved' }
        : car));
      setSelectedCarIds([]);
      bumpCarListVersion();
      toast.success(`${result.updated} vehicle${result.updated === 1 ? '' : 's'} updated`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update selected vehicles');
    } finally {
      setBulkSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (
      !editForm.name.trim() ||
      !editForm.brand.trim() ||
      !editForm.model.trim() ||
      !editForm.location.trim() ||
      !editForm.contactPhone.trim() ||
      !editForm.description.trim() ||
      !Number.isSafeInteger(Number(editForm.year)) ||
      !Number.isSafeInteger(Number(editForm.price)) ||
      !Number.isSafeInteger(Number(editForm.kmDriven))
    ) {
      toast.error('Complete the required vehicle details with valid numeric values.');
      return;
    }
    if ((editForm.status === 'available' || editForm.status === 'reserved') && imageItems.length === 0) {
      toast.error('Add at least one vehicle photo before publishing or reserving this listing.');
      return;
    }

    setSaving(true);
    try {
      const newImages = imageItems.filter((image): image is ImageItem & { file: File } => Boolean(image.file));
      const uploadedPaths = newImages.length
        ? await uploadImages(newImages.map((image) => image.file))
        : [];
      let uploadedIndex = 0;
      const images = imageItems.map((image) => image.file
        ? uploadedPaths[uploadedIndex++]
        : image.src);
      const updateData = {
        name: editForm.name,
        brand: editForm.brand,
        model: editForm.model,
        year: parseInt(editForm.year),
        price: parseInt(editForm.price),
        fuelType: editForm.fuelType,
        transmission: editForm.transmission,
        kmDriven: parseInt(editForm.kmDriven) || 0,
        ownerType: editForm.ownerType,
        location: editForm.location,
        description: editForm.description,
        tags: editForm.tags,
        contactPhone: editForm.contactPhone,
        carNumber: editForm.carNumber,
        color: editForm.color,
        insurance: editForm.insurance,
        rto: editForm.rto,
        sunroof: editForm.sunroof,
        finance: editForm.finance,
        bodyType: editForm.bodyType,
        images,
        active: editForm.status === 'available' || editForm.status === 'reserved',
        status: editForm.status,
      };
      if (editForm.id) {
        await updateCar(editForm.id, updateData);
        toast.success('Car updated successfully');
      } else {
        await createCar(updateData);
        toast.success(editForm.status === 'archived' ? 'Vehicle saved as draft' : 'Vehicle created');
      }
      clearImagePreviews();
      setImageItems([]);
      bumpCarListVersion();
      setViewMode('list');
      loadCars();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save vehicle');
    } finally {
      setSaving(false);
    }
  };

  const filteredCars = cars.filter((car) => {
    const q = search.toLowerCase();
    const matchesStatus = statusFilter === 'all' || getCarStatus(car.status, car.active) === statusFilter;
    const matchesSearch = !q || car.name.toLowerCase().includes(q) ||
      car.brand.toLowerCase().includes(q) ||
      car.location.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const activeCount = cars.filter((c) => c.active).length;
  const inactiveCount = cars.filter((c) => !c.active).length;
  const allFilteredSelected = filteredCars.length > 0 &&
    filteredCars.every((car) => selectedCarIds.includes(car.id));

  return (
    <AnimatePresence>
      {adminPanelOpen && isAdmin && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-[8px]"
            onClick={handleClose}
          />

          {/* Panel */}
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className={viewMode === 'dashboard'
              ? 'fixed inset-0 z-[101] flex flex-col bg-[#0E0D0C]'
              : 'fixed inset-y-0 right-0 z-[101] flex w-full max-w-2xl flex-col border-l border-white/[0.06] bg-[#0d1117]/98 shadow-2xl backdrop-blur-xl'}
          >
            {/* ── Header ── */}
            <div className={`flex h-16 flex-none items-center justify-between border-b px-4 sm:px-6 ${
              viewMode === 'dashboard' ? 'border-[#1A1A1A]' : 'border-white/[0.06]'
            }`}>
              <div className="flex items-center gap-3">
                {viewMode !== 'dashboard' && (
                  <button
                    onClick={() => {
                      if (viewMode === 'edit' || viewMode === 'add') {
                        clearImagePreviews();
                        setImageItems([]);
                        setViewMode('list');
                      } else {
                        setViewMode('dashboard');
                      }
                    }}
                    suppressHydrationWarning
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <Car aria-hidden="true" className={`h-4 w-4 ${viewMode === 'dashboard' ? 'text-[#B4B4B4]' : 'text-[#D7B56D]'}`} />
                <div>
                  <h2 className="text-sm font-semibold text-white sm:text-base">
                    {viewMode === 'dashboard' ? BUSINESS.dealerName : viewMode === 'list' ? 'Inventory Management' : viewMode === 'leads' ? 'Customer enquiries' : viewMode === 'edit' ? 'Edit Car' : 'Add New Car'}
                  </h2>
                  {viewMode === 'list' && (
                    <p className="text-[11px] text-slate-500">
                      {activeCount} active · {inactiveCount} inactive · {cars.length} total
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {viewMode === 'dashboard' && (
                  <>
                    <Button
                      onClick={() => setViewMode('leads')}
                      suppressHydrationWarning
                      className="h-9 rounded-full border border-[#444] bg-transparent px-4 text-sm font-medium text-white transition-colors hover:bg-[#222]"
                    >
                      <Phone aria-hidden="true" className="mr-1.5 h-4 w-4" />
                      Leads
                    </Button>
                    <Button
                      onClick={() => setViewMode('list')}
                      suppressHydrationWarning
                      className="h-9 rounded-full bg-white px-4 text-sm font-medium text-black transition-colors hover:bg-[#E5E5E5]"
                    >
                      <Car aria-hidden="true" className="mr-1.5 h-4 w-4" />
                      Inventory
                    </Button>
                  </>
                )}
                {viewMode === 'list' && (
                  <>
                    <Button
                      onClick={handleAdd}
                      suppressHydrationWarning
                      className="h-8 rounded-lg bg-[#D7B56D] px-3 text-xs font-bold text-[#0A0A0A] hover:bg-[#E7C77B] transition-all"
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add Car
                    </Button>
                    <Button
                      onClick={() => setSellModalOpen(true)}
                      suppressHydrationWarning
                      className="h-8 rounded-lg border border-[#D7B56D]/30 bg-[#D7B56D]/5 px-3 text-xs font-semibold text-[#D7B56D] hover:bg-[#D7B56D]/10 transition-all"
                    >
                      <Car className="mr-1 h-3.5 w-3.5" />
                      Sell Car
                    </Button>
                  </>
                )}
                <button
                  onClick={handleClose}
                  suppressHydrationWarning
                  aria-label="Close admin panel"
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* ── Content ── */}
            <div className="flex-1 overflow-y-auto">
              <AnimatePresence mode="wait">
                {viewMode === 'dashboard' && (
                  <motion.div
                    key="dashboard"
                  >
                    <AdminDashboard />
                  </motion.div>
                )}
                {viewMode === 'leads' && (
                  <motion.div key="leads">
                    <AdminLeads />
                  </motion.div>
                )}
                {viewMode === 'list' && (
                  <motion.div
                    key="list"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="p-5"
                  >
                    {/* Search bar */}
                    <div className="relative mb-4">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search cars by name, brand, or location..."
                        suppressHydrationWarning
                        className="h-10 rounded-xl border-white/[0.06] bg-white/[0.03] pl-10 pr-10 text-sm text-slate-200 placeholder:text-slate-400"
                      />
                      <button
                        onClick={loadCars}
                        suppressHydrationWarning
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:text-[#D7B56D] hover:bg-[#D7B56D]/5 transition-colors"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>

                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      <label className="flex h-9 items-center gap-2 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          aria-label="Select all visible vehicles"
                          checked={allFilteredSelected}
                          onChange={(event) => {
                            const selected = event.target.checked
                              ? filteredCars.map((car) => car.id)
                              : selectedCarIds.filter((id) => !filteredCars.some((car) => car.id === id));
                            setSelectedCarIds(selected);
                          }}
                          className="h-4 w-4 accent-[#D7B56D]"
                        />
                        Select visible
                      </label>
                      <label className="sr-only" htmlFor="inventory-status-filter">Filter by vehicle status</label>
                      <select
                        id="inventory-status-filter"
                        value={statusFilter}
                        onChange={(event) => setStatusFilter(event.target.value as 'all' | CarStatus)}
                        className="h-9 rounded-lg border border-white/[0.08] bg-[#111827] px-3 text-xs text-slate-200"
                      >
                        <option value="all">All statuses</option>
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                        <option value="archived">Archived</option>
                      </select>
                      {selectedCarIds.length > 0 && (
                        <>
                          <label className="sr-only" htmlFor="bulk-car-status">Set selected vehicles status</label>
                          <select
                            id="bulk-car-status"
                            value={bulkStatus}
                            onChange={(event) => setBulkStatus(event.target.value as Exclude<CarStatus, 'sold'>)}
                            className="h-9 rounded-lg border border-white/[0.08] bg-[#111827] px-3 text-xs text-slate-200"
                          >
                            <option value="available">Available</option>
                            <option value="reserved">Reserved</option>
                            <option value="archived">Archived</option>
                          </select>
                          <Button
                            size="sm"
                            onClick={() => void handleBulkStatus()}
                            disabled={bulkSaving}
                            className="h-9 rounded-lg bg-[#D7B56D] px-3 text-xs font-semibold text-[#0A0A0A] hover:bg-[#E7C77B]"
                          >
                            {bulkSaving ? 'Updating…' : `Update ${selectedCarIds.length}`}
                          </Button>
                        </>
                      )}
                    </div>

                    {/* Cars list */}
                    {loading ? (
                      <div className="flex flex-col items-center justify-center py-20">
                        <Loader2 className="h-8 w-8 text-[#D7B56D] animate-spin mb-3" />
                        <p className="text-sm text-slate-400">Loading cars...</p>
                      </div>
                    ) : filteredCars.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-20">
                        <Car className="h-10 w-10 text-slate-700 mb-3" />
                        <p className="text-sm text-slate-500">No cars found</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredCars.map((car) => {
                          const images = typeof car.images === 'string' ? parseImages(car.images) : car.images;
                          const imgSrc = Array.isArray(images) && images.length > 0 ? images[0] : '';
                          const tagList = car.tags ? car.tags.split(',').filter(Boolean) : [];
                          const carStatus = getCarStatus(car.status, car.active);

                          return (
                            <div
                              key={car.id}
                              suppressHydrationWarning
                              className={`group rounded-xl border transition-all duration-200 ${
                                car.active
                                  ? 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]'
                                  : 'border-red-500/10 bg-red-500/[0.02] hover:bg-red-500/[0.04]'
                              }`}
                            >
                              <div className="flex items-center gap-3.5 p-3.5">
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${car.name}`}
                                  checked={selectedCarIds.includes(car.id)}
                                  onChange={(event) => setSelectedCarIds((current) => event.target.checked
                                    ? [...current, car.id]
                                    : current.filter((id) => id !== car.id))}
                                  className="h-4 w-4 shrink-0 accent-[#D7B56D]"
                                />
                                {/* Car image */}
                                <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-white/[0.04] bg-[#111827]">
                                  <div className="absolute inset-0 flex items-center justify-center">
                                    <Car className="h-6 w-6 text-slate-700" />
                                  </div>
                                  {imgSrc && (
                                    <img
                                      src={imgSrc}
                                      alt={car.name}
                                      className="relative z-10 h-full w-full object-cover"
                                      loading="lazy"
                                      onError={(event) => event.currentTarget.classList.add('hidden')}
                                      suppressHydrationWarning
                                    />
                                  )}
                                </div>

                                {/* Car info */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-white truncate">{car.name}</p>
                                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                                        <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{car.location}</span>
                                        <span className="flex items-center gap-1"><Fuel className="h-3 w-3" />{car.fuelType}</span>
                                        <span className="flex items-center gap-1"><Gauge className="h-3 w-3" />{formatKM(car.kmDriven)}</span>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <p className="text-sm font-bold text-white">{formatPrice(car.price)}</p>
                                      <p className="text-[11px] text-[#D7B56D]">EMI from {formatEMI(calcEMI(car.price))}/mo</p>
                                    </div>
                                  </div>

                                  {/* Tags + Actions row */}
                                  <div className="mt-2 flex items-center justify-between">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <Badge suppressHydrationWarning className={`text-[10px] px-2 py-0 h-5 border-0 ${
                                        carStatus === 'available' ? 'bg-emerald-500/15 text-emerald-300' :
                                        carStatus === 'reserved' ? 'bg-amber-500/15 text-amber-300' :
                                        carStatus === 'sold' ? 'bg-sky-500/15 text-sky-300' :
                                        'bg-white/10 text-slate-300'
                                      }`}>
                                        {carStatus[0].toUpperCase() + carStatus.slice(1)}
                                      </Badge>
                                      {tagList.map((tag) => (
                                        <Badge key={tag} suppressHydrationWarning className={`${getTagColor(tag)} text-[10px] px-2 py-0 h-5 border-0`}>
                                          {getTagLabel(tag)}
                                        </Badge>
                                      ))}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        onClick={() => handleToggleActive(car.id, car.active)}
                                        suppressHydrationWarning
                                        className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                                          car.active
                                            ? 'text-emerald-400 hover:bg-emerald-500/10'
                                            : 'text-red-400 hover:bg-red-500/10'
                                        }`}
                                        title={car.active ? 'Archive' : 'Make available'}
                                      >
                                        {car.active ? <ToggleRight className="h-4 w-4" /> : <ToggleLeft className="h-4 w-4" />}
                                      </button>
                                      <button
                                        onClick={() => { void shareCarToWhatsApp({ ...car, images: Array.isArray(images) ? images : [] }); }}
                                        title="Share on WhatsApp"
                                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                                        suppressHydrationWarning
                                      >
                                        <Share2 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        onClick={() => handleEdit(car)}
                                        suppressHydrationWarning
                                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-[#D7B56D] hover:bg-[#D7B56D]/5 transition-colors"
                                        title="Edit"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      {deleteConfirm === car.id ? (
                                        <div className="flex items-center gap-1">
                                          <button
                                            onClick={() => handleDelete(car.id)}
                                            suppressHydrationWarning
                                            className="h-7 rounded-lg bg-red-500/20 px-2.5 text-[10px] font-semibold text-red-400 hover:bg-red-500/30 transition-colors"
                                          >
                                            Confirm
                                          </button>
                                          <button
                                            onClick={() => setDeleteConfirm(null)}
                                            suppressHydrationWarning
                                            className="h-7 rounded-lg bg-white/[0.05] px-2.5 text-[10px] font-semibold text-slate-400 hover:bg-white/[0.1] transition-colors"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          onClick={() => setDeleteConfirm(car.id)}
                                          suppressHydrationWarning
                                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/5 transition-colors"
                                          title="Delete"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* ── Edit / Add Form ── */}
                {(viewMode === 'edit' || viewMode === 'add') && (
                  <motion.div
                    key="edit"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="p-5"
                  >
                    <div className="space-y-4">
                      {/* Section: Basic Info */}
                      <div>
                        <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          <Car className="h-3.5 w-3.5 text-[#D7B56D]" />
                          Car Details
                          <span className="flex-1 h-px bg-gradient-to-r from-[#D7B56D]/20 to-transparent ml-2" />
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="col-span-2">
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Car Name *</label>
                            <Input
                              value={editForm.name}
                              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                              placeholder="e.g. Maruti Suzuki Swift VXI"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Brand *</label>
                            <div className="relative">
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                              <select
                                value={editForm.brand}
                                onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                                suppressHydrationWarning
                                className="h-10 w-full appearance-none rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 pr-9 text-sm text-slate-200 outline-none hover:bg-white/[0.05]"
                              >
                                <option value="" className="bg-[#111827]">Select Brand</option>
                                {BRANDS.map((b) => <option key={b} value={b} className="bg-[#111827]">{b}</option>)}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Model</label>
                            <Input
                              value={editForm.model}
                              onChange={(e) => setEditForm({ ...editForm, model: e.target.value })}
                              placeholder="e.g. Swift VXI"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Year</label>
                            <div className="relative">
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                              <select
                                value={editForm.year}
                                onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
                                suppressHydrationWarning
                                className="h-10 w-full appearance-none rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 pr-9 text-sm text-slate-200 outline-none hover:bg-white/[0.05]"
                              >
                                {YEARS.map((y) => <option key={y} value={y} className="bg-[#111827]">{y}</option>)}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Price (₹) *</label>
                            <Input
                              type="number"
                              value={editForm.price}
                              onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                              placeholder="e.g. 650000"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Section: Specs */}
                      <div>
                        <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          <Gauge className="h-3.5 w-3.5 text-[#D7B56D]" />
                          Specifications
                          <span className="flex-1 h-px bg-gradient-to-r from-[#D7B56D]/20 to-transparent ml-2" />
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Fuel Type</label>
                            <div className="relative">
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                              <select
                                value={editForm.fuelType}
                                onChange={(e) => setEditForm({ ...editForm, fuelType: e.target.value })}
                                suppressHydrationWarning
                                className="h-10 w-full appearance-none rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 pr-9 text-sm text-slate-200 outline-none hover:bg-white/[0.05]"
                              >
                                {FUEL_TYPES.map((f) => <option key={f} value={f} className="bg-[#111827]">{f}</option>)}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Transmission</label>
                            <div className="relative">
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                              <select
                                value={editForm.transmission}
                                onChange={(e) => setEditForm({ ...editForm, transmission: e.target.value })}
                                suppressHydrationWarning
                                className="h-10 w-full appearance-none rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 pr-9 text-sm text-slate-200 outline-none hover:bg-white/[0.05]"
                              >
                                {TRANSMISSIONS.map((t) => <option key={t} value={t} className="bg-[#111827]">{t}</option>)}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">KM Driven</label>
                            <Input
                              type="number"
                              value={editForm.kmDriven}
                              onChange={(e) => setEditForm({ ...editForm, kmDriven: e.target.value })}
                              placeholder="e.g. 12000"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Owner Type</label>
                            <div className="relative">
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                              <select
                                value={editForm.ownerType}
                                onChange={(e) => setEditForm({ ...editForm, ownerType: e.target.value })}
                                suppressHydrationWarning
                                className="h-10 w-full appearance-none rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 pr-9 text-sm text-slate-200 outline-none hover:bg-white/[0.05]"
                              >
                                {OWNER_TYPES.map((o) => <option key={o} value={o} className="bg-[#111827]">{o}</option>)}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="car-body-type" className="mb-1.5 block text-[11px] font-medium text-slate-500">Body Type</label>
                            <Input
                              id="car-body-type"
                              value={editForm.bodyType}
                              onChange={(event) => setEditForm({ ...editForm, bodyType: event.target.value })}
                              placeholder="SUV, sedan, hatchback..."
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label htmlFor="car-color" className="mb-1.5 block text-[11px] font-medium text-slate-500">Colour</label>
                            <Input
                              id="car-color"
                              value={editForm.color}
                              onChange={(event) => setEditForm({ ...editForm, color: event.target.value })}
                              placeholder="Pearl white"
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label htmlFor="car-insurance" className="mb-1.5 block text-[11px] font-medium text-slate-500">Insurance</label>
                            <Input
                              id="car-insurance"
                              value={editForm.insurance}
                              onChange={(event) => setEditForm({ ...editForm, insurance: event.target.value })}
                              placeholder="Valid through date or status"
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label htmlFor="car-rto" className="mb-1.5 block text-[11px] font-medium text-slate-500">RTO</label>
                            <Input
                              id="car-rto"
                              value={editForm.rto}
                              onChange={(event) => setEditForm({ ...editForm, rto: event.target.value })}
                              placeholder="CG-04"
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label htmlFor="car-sunroof" className="mb-1.5 block text-[11px] font-medium text-slate-500">Sunroof</label>
                            <select
                              id="car-sunroof"
                              value={editForm.sunroof}
                              onChange={(event) => setEditForm({ ...editForm, sunroof: event.target.value })}
                              className="h-10 w-full rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 text-sm text-slate-200"
                            >
                              <option value="No">No</option>
                              <option value="Single Pane">Single pane</option>
                              <option value="Panoramic">Panoramic</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="car-finance" className="mb-1.5 block text-[11px] font-medium text-slate-500">Finance</label>
                            <Input
                              id="car-finance"
                              value={editForm.finance}
                              onChange={(event) => setEditForm({ ...editForm, finance: event.target.value })}
                              placeholder="Finance options"
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Section: Location & Contact */}
                      <div>
                        <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          <Phone className="h-3.5 w-3.5 text-[#D7B56D]" />
                          Location & Contact
                          <span className="flex-1 h-px bg-gradient-to-r from-[#D7B56D]/20 to-transparent ml-2" />
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Location</label>
                            <Input
                              value={editForm.location}
                              onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                              placeholder="e.g. Mumbai, Maharashtra"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Contact Phone</label>
                            <Input
                              value={editForm.contactPhone}
                              onChange={(e) => setEditForm({ ...editForm, contactPhone: e.target.value })}
                              placeholder={BUSINESS.phones[1].display}
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Car Number</label>
                            <Input
                              value={editForm.carNumber}
                              onChange={(e) => setEditForm({ ...editForm, carNumber: e.target.value })}
                              placeholder="MH 01 AB 1234"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Tags (comma-separated)</label>
                            <Input
                              value={editForm.tags}
                              onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
                              placeholder="featured, urgent, best_deal"
                              suppressHydrationWarning
                              className="h-10 rounded-lg border-white/[0.06] bg-white/[0.03] text-sm text-slate-200 placeholder:text-slate-400"
                            />
                          </div>
                          <div className="col-span-2">
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <label htmlFor="car-photos" className="text-[11px] font-medium text-slate-300">
                                Vehicle photos ({imageItems.length}/{MAX_CAR_IMAGES})
                              </label>
                              <span className="text-[11px] text-slate-500">JPEG, PNG or WebP · up to 8 MB each</span>
                            </div>
                            <input
                              id="car-photos"
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              multiple
                              disabled={saving || imageItems.length >= MAX_CAR_IMAGES}
                              onChange={(event) => {
                                handleImageSelection(event.currentTarget.files);
                                event.currentTarget.value = '';
                              }}
                              className="block w-full text-xs text-slate-300 file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:text-xs file:font-semibold file:text-white hover:file:bg-white/15 disabled:opacity-50"
                            />
                            {imageItems.length === 0 && (
                              <p className="mt-2 text-xs text-slate-400">No photos added. Listings need at least one photo to be available or reserved.</p>
                            )}
                            {imageItems.length > 0 && (
                              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                {imageItems.map((image, index) => (
                                  <div key={image.id} className="overflow-hidden rounded-lg border border-white/[0.08] bg-black/20">
                                    <img
                                      src={image.src}
                                      alt={`${editForm.name || 'Vehicle'} photo ${index + 1}`}
                                      className="h-24 w-full object-cover"
                                    />
                                    <div className="flex items-center justify-between gap-1 p-1.5">
                                      <span className="truncate text-[10px] text-slate-400">
                                        {index === 0 ? 'Cover photo' : `Photo ${index + 1}`}
                                      </span>
                                      <div className="flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          aria-label={`Move photo ${index + 1} earlier`}
                                          disabled={saving || index === 0}
                                          onClick={() => handleMoveImage(index, -1)}
                                          className="h-7 min-w-7 rounded bg-white/5 px-1 text-xs text-slate-200 disabled:opacity-30"
                                        >
                                          <ChevronUp aria-hidden="true" className="mx-auto h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={`Move photo ${index + 1} later`}
                                          disabled={saving || index === imageItems.length - 1}
                                          onClick={() => handleMoveImage(index, 1)}
                                          className="h-7 min-w-7 rounded bg-white/5 px-1 text-xs text-slate-200 disabled:opacity-30"
                                        >
                                          <ChevronDown aria-hidden="true" className="mx-auto h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={`Remove photo ${index + 1}`}
                                          onClick={() => handleRemoveImage(image)}
                                          disabled={saving}
                                          className="h-7 rounded bg-red-500/10 px-2 text-[10px] text-red-300 hover:bg-red-500/20"
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="col-span-2">
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-500">Description</label>
                            <textarea
                              value={editForm.description}
                              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                              placeholder="Describe the car..."
                              rows={3}
                              suppressHydrationWarning
                              className="w-full rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-400 outline-none hover:bg-white/[0.05] focus:border-[#D7B56D]/30 resize-none"
                            />
                          </div>
                          <div className="col-span-2 flex items-center gap-3">
                            <label htmlFor="car-status" className="text-[11px] font-medium text-slate-500">Vehicle status:</label>
                            <select
                              id="car-status"
                              value={editForm.status}
                              onChange={(event) => {
                                const status = event.target.value as EditForm['status'];
                                setEditForm({
                                  ...editForm,
                                  status,
                                  active: status === 'available' || status === 'reserved',
                                });
                              }}
                              className="h-9 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 text-xs text-slate-200"
                            >
                              <option value="available">Available</option>
                              <option value="reserved">Reserved</option>
                              <option value="sold">Sold</option>
                              <option value="archived">Archived</option>
                            </select>
                          </div>
                          {editForm.id && (
                            <div className="col-span-2 rounded-lg border border-white/[0.06] bg-black/20 p-3">
                              <div className="mb-2 flex items-center justify-between">
                                <h4 className="text-xs font-semibold text-slate-200">Status history</h4>
                                {historyError && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (editForm.id) void loadStatusHistory(editForm.id);
                                    }}
                                    className="text-xs text-[#D7B56D] hover:text-[#E7C77B]"
                                  >
                                    Retry
                                  </button>
                                )}
                              </div>
                              {historyLoading ? (
                                <p className="text-xs text-slate-400">Loading vehicle history…</p>
                              ) : historyError ? (
                                <p role="alert" className="text-xs text-red-300">Could not load vehicle status history.</p>
                              ) : statusHistory.length === 0 ? (
                                <p className="text-xs text-slate-400">No status changes have been recorded.</p>
                              ) : (
                                <ol className="space-y-2">
                                  {statusHistory.map((entry) => (
                                    <li key={entry.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs">
                                      <span className="text-slate-200">
                                        {entry.fromStatus ? `${entry.fromStatus} → ` : ''}
                                        {entry.toStatus}
                                        {entry.note ? ` · ${entry.note}` : ''}
                                        {entry.actor ? ` · ${entry.actor.username}` : ''}
                                      </span>
                                      <time dateTime={entry.createdAt} className="text-slate-400">
                                        {new Date(entry.createdAt).toLocaleString()}
                                      </time>
                                    </li>
                                  ))}
                                </ol>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Save button */}
                      <div className="sticky bottom-0 pt-3 pb-2 bg-[#0d1117]/90 backdrop-blur-sm border-t border-white/[0.04]">
                        <Button
                          onClick={handleSaveEdit}
                          disabled={saving}
                          suppressHydrationWarning
                          className="h-11 w-full rounded-xl bg-[#D7B56D] text-sm font-bold text-[#0A0A0A] hover:bg-[#E7C77B] transition-all shadow-[0_0_20px_rgba(215,181,109,0.15)] disabled:opacity-50"
                        >
                          {saving ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <Save className="mr-2 h-4 w-4" />
                              {viewMode === 'edit' ? 'Save Changes' : 'Add Car'}
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
