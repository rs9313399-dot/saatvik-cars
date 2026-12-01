import type { Car, CarFilters, CarStatus, CarStatusHistoryEntry, Stats } from './types';
import { useStore } from './store';
import { MAX_CAR_IMAGE_SIZE_BYTES, MAX_CAR_IMAGES } from './inventory';

const API_BASE = '/api';

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: HeadersInit = {};

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...headers, ...options.headers },
      credentials: 'include',
    });

    if (!response.ok) {
      if (response.status === 401) {
        useStore.getState().setIsAdmin(false);
      }

      const body = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new ApiError(
        body.error || `Request failed with status ${response.status}`,
        response.status,
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Network error. Please check your connection.', 0);
  }
}

export async function fetchCars(
  filters?: CarFilters,
): Promise<{ cars: Car[]; total: number; totalActive: number; page: number; pages: number; models: string[]; locations: string[] }> {
  const params = new URLSearchParams();

  if (filters) {
    if (filters.brand) params.set('brand', filters.brand);
    if (filters.model) params.set('model', filters.model);
    if (filters.fuelType) params.set('fuelType', filters.fuelType);
    if (filters.transmission) params.set('transmission', filters.transmission);
    if (filters.minPrice !== undefined) params.set('minPrice', String(filters.minPrice));
    if (filters.maxPrice !== undefined) params.set('maxPrice', String(filters.maxPrice));
    if (filters.minKm !== undefined) params.set('minKm', String(filters.minKm));
    if (filters.maxKm !== undefined) params.set('maxKm', String(filters.maxKm));
    if (filters.minYear !== undefined) params.set('minYear', String(filters.minYear));
    if (filters.maxYear !== undefined) params.set('maxYear', String(filters.maxYear));
    if (filters.ownerType) params.set('ownerType', filters.ownerType);
    if (filters.location) params.set('location', filters.location);
    if (filters.category) params.set('category', filters.category);
    if (filters.tags) params.set('tags', filters.tags);
    if (filters.sort) params.set('sort', filters.sort);
    if (filters.search) params.set('search', filters.search);
    if (filters.page !== undefined) params.set('page', String(filters.page));
    if (filters.limit !== undefined) params.set('limit', String(filters.limit));
    if (filters.all) params.set('all', 'true');
    if (filters.status) params.set('status', filters.status);
  }

  const queryString = params.toString();
  const path = `/cars${queryString ? `?${queryString}` : ''}`;
  return request<{ cars: Car[]; total: number; totalActive: number; page: number; pages: number; models: string[]; locations: string[] }>(path);
}

export async function fetchFeaturedCars(): Promise<Car[]> {
  const result = await request<{ cars: Car[]; total: number }>('/cars?featured=true');
  return result.cars;
}

export async function fetchCar(idOrSlug: string): Promise<Car> {
  const result = await request<{ car: Car }>(`/cars/${encodeURIComponent(idOrSlug)}`);
  return result.car;
}

export async function createCar(
  data: Omit<Partial<Car>, 'tags'> &
    { tags?: string | string[] } &
    {
      name: string;
      brand: string;
      model: string;
      year: number;
      price: number;
      fuelType: string;
      transmission: string;
      kmDriven: number;
      ownerType: string;
      location: string;
      description: string;
      contactPhone: string;
    },
): Promise<Car> {
  const result = await request<{ car: Car }>('/cars', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return result.car;
}

export async function updateCar(id: string, data: Record<string, unknown>): Promise<Car> {
  const result = await request<{ car: Car }>(`/cars/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return result.car;
}

export async function deleteCar(id: string): Promise<void> {
  await request<void>(`/cars/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function toggleCarActive(id: string, active: boolean): Promise<void> {
  await request<void>(`/cars/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export async function bulkUpdateCarStatus(
  ids: string[],
  status: Exclude<CarStatus, 'sold'>,
): Promise<{ updated: number; status: CarStatus }> {
  return request('/cars/bulk', {
    method: 'PATCH',
    body: JSON.stringify({ ids, status }),
  });
}

export async function fetchCarStatusHistory(id: string): Promise<CarStatusHistoryEntry[]> {
  const result = await request<{ history: CarStatusHistoryEntry[] }>(
    `/cars/${encodeURIComponent(id)}/history`,
  );
  return result.history;
}

export async function uploadImages(files: File[]): Promise<string[]> {
  if (files.length > MAX_CAR_IMAGES) {
    throw new ApiError(`Choose no more than ${MAX_CAR_IMAGES} images at a time.`, 400);
  }

  const paths: string[] = [];
  for (const file of files) {
    if (file.size < 1 || file.size > MAX_CAR_IMAGE_SIZE_BYTES) {
      throw new ApiError('Each image must be no larger than 8 MB.', 400);
    }
    const authorization = await request<{
      uploadUrl: string;
      path: string;
    }>('/upload', {
      method: 'POST',
      body: JSON.stringify({ contentType: file.type, size: file.size }),
    });
    const response = await fetch(authorization.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({ message: 'Upload failed' }));
      throw new ApiError(
        body.message || `Image storage upload failed (HTTP ${response.status}).`,
        response.status,
      );
    }

    paths.push(authorization.path);
  }

  return paths;
}

export async function loginAdmin(username: string, password: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      credentials: 'include',
    });

    if (!response.ok) {
      if (response.status === 401) return false;
      const result = await response.json().catch(() => ({ error: 'Admin login failed.' }));
      throw new ApiError(result.error || 'Admin login failed.', response.status);
    }

    const result = await response.json() as { success?: boolean };
    if (!result.success) return false;

    useStore.getState().setIsAdmin(true);
    return true;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return false;
  }
}

export async function checkAuth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/auth/check`, {
      credentials: 'include',
    });

    if (!response.ok) {
      useStore.getState().setIsAdmin(false);
      return false;
    }

    const result = await response.json() as { authenticated?: boolean };
    useStore.getState().setIsAdmin(result.authenticated === true);
    return result.authenticated === true;
  } catch {
    useStore.getState().setIsAdmin(false);
    return false;
  }
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Ignore network failures; clear the local admin UI state regardless.
  } finally {
    useStore.getState().setIsAdmin(false);
  }
}

export async function fetchStats(): Promise<Stats & { topViewedCars: Car[]; inactiveCars: number }> {
  return request<Stats & { topViewedCars: Car[]; inactiveCars: number }>('/stats');
}

export interface DashboardData {
  range: { from: string; to: string; granularity: 'month' | 'year' };
  overview: {
    totalVehicles: number;
    availableVehicles: number;
    activeListings: number;
    inactiveListings: number;
    soldVehicles: number;
    reservedVehicles: number | null;
    totalEnquiries: number;
    newEnquiries: number;
    activeLeads: number;
    interestedLeads: number;
    convertedLeads: number | null;
    lostLeads: number;
    followUpsDue: number;
    conversionRate: number;
    sales: number;
    revenue: number;
  };
  series: Array<{
    period: string;
    inventoryAdded: number;
    sales: number;
    revenue: number;
    enquiries: number;
  }>;
  popularBrands: Array<{ brand: string; listings: number; views: number }>;
  mostViewedVehicles: Array<Pick<Car, 'id' | 'name' | 'brand' | 'price' | 'views'> & { images: string[] }>;
  activity: Array<{ id: string; type: string; title: string; occurredAt: string }>;
}

export async function fetchDashboard(filters?: {
  from?: string;
  to?: string;
  granularity?: 'month' | 'year';
}): Promise<DashboardData> {
  const params = new URLSearchParams();
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.granularity) params.set('granularity', filters.granularity);
  const query = params.toString();
  return request<DashboardData>(`/dashboard${query ? `?${query}` : ''}`);
}

export type LeadStatus = 'new' | 'contacted' | 'interested' | 'negotiation' | 'converted' | 'lost';

export interface AdminLead {
  id: string;
  type: string;
  source: 'website' | 'vehicle_detail_page' | 'whatsapp' | 'phone' | 'manual';
  name: string;
  email: string;
  phone: string;
  carName: string;
  message: string;
  preferredDate: string;
  status: LeadStatus;
  assignedAdminId: string | null;
  assignedAdmin: { id: string; username: string } | null;
  archivedAt: string | null;
  createdAt: string;
  possibleDuplicate: boolean;
  followUps: Array<{
    id: string;
    status: 'pending' | 'completed' | 'cancelled';
    dueAt: string | null;
    note: string;
    assignedAdminId: string | null;
  }>;
  activities: Array<{
    id: string;
    action: string;
    detail: string;
    createdAt: string;
    actor: { username: string } | null;
  }>;
}

export interface LeadAdmin {
  id: string;
  username: string;
}

export interface LeadDashboardStats {
  total: number;
  new: number;
  followUpsDue: number;
  interested: number;
  converted: number;
  lost: number;
  conversionRate: number;
}

export async function fetchLeads(includeArchived = false, page = 1): Promise<{
  leads: AdminLead[];
  count: number;
  admins: LeadAdmin[];
  page: number;
  pageSize: number;
  stats: LeadDashboardStats;
}> {
  const params = new URLSearchParams({ page: String(page) });
  if (includeArchived) params.set('includeArchived', 'true');
  return request<{
    leads: AdminLead[];
    count: number;
    admins: LeadAdmin[];
    page: number;
    pageSize: number;
    stats: LeadDashboardStats;
  }>(
    `/leads?${params.toString()}`,
  );
}

export async function createManualLead(data: {
  name: string;
  phone: string;
  email: string;
  carName: string;
  message: string;
  source: AdminLead['source'];
}): Promise<AdminLead> {
  const result = await request<{ lead: AdminLead }>('/leads/admin', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return result.lead;
}

export async function updateLead(
  id: string,
  changes: { status?: LeadStatus; assignedAdminId?: string | null; archived?: boolean },
): Promise<AdminLead> {
  const result = await request<{ lead: AdminLead }>('/leads/admin', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...changes }),
  });
  return result.lead;
}

export async function restoreLead(id: string): Promise<AdminLead> {
  const result = await request<{ lead: AdminLead }>('/leads/admin', {
    method: 'PATCH',
    body: JSON.stringify({ id, archived: false }),
  });
  return result.lead;
}

export async function addLeadNote(leadId: string, note: string): Promise<void> {
  await request('/leads/notes', { method: 'POST', body: JSON.stringify({ leadId, note }) });
}

export async function recordLeadContact(
  leadId: string,
  channel: 'phone' | 'whatsapp',
): Promise<void> {
  await request('/leads/activities', {
    method: 'POST',
    body: JSON.stringify({ leadId, action: `${channel}_contact_recorded` }),
  });
}

export async function createLeadFollowUp(data: {
  leadId: string;
  note: string;
  dueAt: string | null;
  assignedAdminId?: string;
}): Promise<void> {
  await request('/leads/follow-ups', { method: 'POST', body: JSON.stringify(data) });
}

export async function updateLeadFollowUp(
  followUpId: string,
  status: 'completed' | 'cancelled',
): Promise<void> {
  await request('/leads/follow-ups', {
    method: 'PATCH',
    body: JSON.stringify({ followUpId, status }),
  });
}

export async function trackClick(
  carId: string,
  type: 'call' | 'whatsapp',
): Promise<void> {
  request<void>(`/stats/${encodeURIComponent(carId)}`, {
    method: 'POST',
    body: JSON.stringify({ type }),
  }).catch(() => {
    // Tracking must not block the UI.
  });
}
