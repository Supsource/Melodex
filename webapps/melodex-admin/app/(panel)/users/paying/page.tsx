import { UserDirectory } from "@/components/admin/user-directory";

export default function PayingUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <UserDirectory filter="paying" searchParams={searchParams} />;
}
