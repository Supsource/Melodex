import { UserDirectory } from "@/components/admin/user-directory";

export default function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <UserDirectory filter="all" searchParams={searchParams} />;
}
