"use client";

import React from 'react';
import { CalendarClock, Layers, UserCheck } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ModulePage } from '@/components/ops/ModulePage';
import { TimetableViewer } from '@/components/academics/timetable/TimetableViewer';
import { TimetableWizard } from '@/components/academics/timetable/TimetableWizard';
import { CoverPanel } from '@/components/academics/timetable/CoverPanel';
import { FEATURE_ICONS } from '@/components/ui/featureIcons';

export default function TimetablePage() {
    const { can, role } = useAuth();
    const manager = can('timetable.manage');
    return (
        <ModulePage
            module="timetable"
            title="Timetable"
            eyebrow="Academics"
            description={manager ? 'View lessons, plan a new timetable or arrange cover.' : 'Check lessons by day or week.'}
            icon={FEATURE_ICONS.timetable}
            hue="teal"
            tabs={[
                { id: 'view', label: 'Lessons', icon: CalendarClock, hue: 'teal', render: () => <TimetableViewer canManage={manager} canBrowse={role !== 'STUDENT'} /> },
                { id: 'build', label: 'Set up & publish', shortLabel: 'Set up', icon: Layers, hue: 'violet', visible: manager, render: () => <TimetableWizard /> },
                { id: 'cover', label: 'Lesson cover', shortLabel: 'Cover', icon: UserCheck, hue: 'rose', visible: manager, render: () => <CoverPanel /> },
            ]}
        />
    );
}
