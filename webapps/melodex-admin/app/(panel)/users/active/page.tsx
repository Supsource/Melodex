import { UserDirectory } from "@/components/admin/user-directory";

export default function ActiveUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <UserDirectory filter="active" searchParams={searchParams} />;
}
