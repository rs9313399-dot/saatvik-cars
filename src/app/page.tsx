'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useStore } from '@/lib/store';
import Navbar from '@/components/cars/Navbar';
import Hero from '@/components/cars/Hero';
import BrandMarquee from '@/components/cars/BrandMarquee';
import CarCategories from '@/components/cars/CarCategories';
import FeaturedCars from '@/components/cars/FeaturedCars';
import HowItWorks from '@/components/cars/HowItWorks';
import AboutSection from '@/components/cars/AboutSection';
import CustomerReviews from '@/components/cars/CustomerReviews';
import BlogSection from '@/components/cars/BlogSection';
import FAQSection from '@/components/cars/FAQSection';
import CTA from '@/components/cars/CTA';
import Footer from '@/components/cars/Footer';
import LiveChatWidget from '@/components/cars/LiveChatWidget';
import { checkAuth } from '@/lib/api';

const SellCarModal = dynamic(() => import('@/components/cars/SellCarModal'), { ssr: false });
const SellValuationModal = dynamic(() => import('@/components/cars/SellValuationModal'), { ssr: false });
const AdminLoginModal = dynamic(() => import('@/components/cars/AdminLoginModal'), { ssr: false });
const AdminPanel = dynamic(() => import('@/components/cars/AdminPanel'), { ssr: false });
const WishlistDrawer = dynamic(() => import('@/components/cars/WishlistDrawer'), { ssr: false });

export default function Home() {
  const { hydrate } = useStore();
  const sellModalOpen = useStore((state) => state.sellModalOpen);
  const sellValuationOpen = useStore((state) => state.sellValuationOpen);
  const loginModalOpen = useStore((state) => state.loginModalOpen);
  const adminPanelOpen = useStore((state) => state.adminPanelOpen);
  const isAdmin = useStore((state) => state.isAdmin);
  const wishlistOpen = useStore((state) => state.wishlistOpen);

  useEffect(() => {
    hydrate();
    void checkAuth();
  }, [hydrate]);

  return (
    <div className="site-premium min-h-screen flex flex-col overflow-x-hidden bg-[#0A0A0A] text-foreground">
      <Navbar />
      <main id="main-content" className="flex-1">
        <Hero />
        <FeaturedCars />
        <BrandMarquee />
        <CarCategories />
        <HowItWorks />
        <AboutSection />
        <CustomerReviews />
        <BlogSection />
        <FAQSection />
        <CTA />
      </main>
      <Footer />
      {sellModalOpen && <SellCarModal />}
      {sellValuationOpen && <SellValuationModal />}
      {loginModalOpen && <AdminLoginModal />}
      {adminPanelOpen && isAdmin && <AdminPanel />}
      {wishlistOpen && <WishlistDrawer />}
      <LiveChatWidget />
    </div>
  );
}
