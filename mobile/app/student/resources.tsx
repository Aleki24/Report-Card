import { useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui';
import { ResourceLibrary } from '@/components/resources/ResourceLibrary';

export default function ResourcesScreen() {
    const { subject } = useLocalSearchParams<{ subject?: string }>();
    return (
        <Screen>
            <ResourceLibrary key={subject} initialSubject={subject} />
        </Screen>
    );
}
