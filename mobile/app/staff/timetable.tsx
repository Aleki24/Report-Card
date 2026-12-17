import React from 'react';
import { CoverPanel, TimetableViewer } from '@/components/academics/TimetablePanels';
import { TimetableWizard } from '@/components/academics/TimetableWizard';
import { ModuleScreen } from '@/components/ops/ModuleScreen';
import { useCurrentUser } from '@/lib/UserContext';

export default function TimetableScreen() {
    const { can, role } = useCurrentUser();
    const manager = can('timetable.manage');
    return (
        <ModuleScreen
            screen="timetable"
            title="Timetable"
            description={manager ? 'View lessons, plan a new timetable or arrange cover.' : 'Check lessons by day or week.'}
            tabs={[
                { id: 'view', label: 'Lessons', render: () => <TimetableViewer canManage={manager} canBrowse={role !== 'STUDENT'} /> },
                { id: 'build', label: 'Set up', visible: manager, render: () => <TimetableWizard /> },
                { id: 'cover', label: 'Cover', visible: manager, render: () => <CoverPanel /> },
            ]}
        />
    );
}
