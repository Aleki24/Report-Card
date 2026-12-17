import { Tabs } from 'expo-router/js-tabs';
import { Menu } from 'lucide-react-native';
import { useCurrentUser } from '@/lib/UserContext';
import { STAFF_ROLES, STAFF_SCREENS, getStaffNav, type StaffScreen } from '@/lib/roles';
import { RoleGroup, TabIcon, useTabScreenOptions } from '@/components/nav';

/** Routes that exist in the tree but never get a tab of their own. */
const DETAIL_ROUTES = ['people/[id]', 'pending-schools', 'platform-billing', 'promotion'] as const;

export default function StaffTabsLayout() {
    return <RoleGroup roles={STAFF_ROLES}><StaffTabs /></RoleGroup>;
}

function StaffTabs() {
    const { viewer } = useCurrentUser();
    const { primary } = getStaffNav(viewer);
    const tabs = new Set<StaffScreen>(primary);

    const tabScreenOptions = useTabScreenOptions();
    return (
        <Tabs screenOptions={tabScreenOptions}>
            {(Object.keys(STAFF_SCREENS) as StaffScreen[]).map((name) => {
                const meta = STAFF_SCREENS[name];
                return (
                    <Tabs.Screen
                        key={name}
                        name={name}
                        options={{
                            title: meta.title,
                            tabBarLabel: meta.tabLabel,
                            // Everything outside the role's four is reached through More.
                            href: tabs.has(name) ? undefined : null,
                            tabBarIcon: ({ color }) => <TabIcon icon={meta.icon} color={color} />,
                        }}
                    />
                );
            })}
            <Tabs.Screen
                name="more"
                options={{
                    title: 'More',
                    tabBarIcon: ({ color }) => <TabIcon icon={Menu} color={color} />,
                }}
            />
            {DETAIL_ROUTES.map((name) => (
                <Tabs.Screen key={name} name={name} options={{ href: null, ...((name === 'pending-schools' || name === 'platform-billing') && { tabBarStyle: { display: 'none' } }) }} />
            ))}
        </Tabs>
    );
}
