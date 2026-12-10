import type { Metadata } from 'next';
import { DevicesScreen } from '@/components/organisms/devices-screen';
export const metadata: Metadata = { title: 'Devices' };
export default function Page() { return <DevicesScreen />; }
