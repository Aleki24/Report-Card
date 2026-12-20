import { RequireScreen } from '@/components/RequireScreen';
import { Screen } from '@/components/ui';
import { ResourceLibrary } from '@/components/resources/ResourceLibrary';

export default function ResourcesScreen() {
    return (
        <RequireScreen screen="resources">
            <Screen>
                <ResourceLibrary />
            </Screen>
        </RequireScreen>
    );
}
