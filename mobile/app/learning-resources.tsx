import { useRouter } from 'expo-router';
import { LearningResources } from '@/components/LearningResources';

export default function LearningRoute() {
    const router = useRouter();
    return <LearningResources onClose={() => router.canGoBack() ? router.back() : router.replace('/')} />;
}
