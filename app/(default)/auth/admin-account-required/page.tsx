import AccessRequiredCard from "@/components/AccessRequiredCard";


export default function Page() {
    return (
        <AccessRequiredCard title="Admin Account Required">
            You tried to access a page that requires an admin account.
            If you have an admin account, please log in and try again.
        </AccessRequiredCard>
    );
}
