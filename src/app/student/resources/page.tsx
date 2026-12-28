import ResourceLibrary from '@/components/resources/ResourceLibrary';

export default async function ResourcesPage({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
    const { subject } = await searchParams;
    return <ResourceLibrary bookLibraryHref="/student/learning-resources" initialSubject={typeof subject === 'string' ? subject : ''} />;
}
