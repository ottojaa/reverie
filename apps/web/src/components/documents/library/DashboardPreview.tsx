import { PreviewFrame } from '../PreviewFrame';
import { LibraryDashboardBody, LibraryDashboardHeader, useLibraryDashboardData } from './LibraryDashboard';

/** The dashboard as a picture under a push: the same data and body as the page, the header only drawn to take its height. */
export function DashboardPreview() {
    const data = useLibraryDashboardData();

    return (
        <PreviewFrame header={<LibraryDashboardHeader data={data} isMeasure />}>
            <LibraryDashboardBody data={data} />
        </PreviewFrame>
    );
}
