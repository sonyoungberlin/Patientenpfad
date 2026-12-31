CREATE TABLE "DeletedPracticeCatalogVersion" (
    "practice_id" TEXT NOT NULL,
    "catalog_case_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    CONSTRAINT "DeletedPracticeCatalogVersion_pkey" PRIMARY KEY ("catalog_case_id", "version")
);

CREATE FUNCTION work_process_guard_version() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
    next_available_version INTEGER;
BEGIN
    PERFORM public.work_process_lock();
    SELECT GREATEST(
        COALESCE((SELECT MAX(version) FROM public."PracticeCatalogEntry" WHERE catalog_case_id = NEW.catalog_case_id), 0),
        COALESCE((SELECT MAX(version) FROM public."DeletedPracticeCatalogVersion" WHERE catalog_case_id = NEW.catalog_case_id), 0)
    ) + 1 INTO next_available_version;
    NEW.version := GREATEST(NEW.version, next_available_version);
    RETURN NEW;
END;
$$;

CREATE FUNCTION work_process_reserve_deleted_version() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
BEGIN
    PERFORM public.work_process_lock();
    INSERT INTO public."DeletedPracticeCatalogVersion" (practice_id, catalog_case_id, version)
    VALUES (OLD.practice_id, OLD.catalog_case_id, OLD.version)
    ON CONFLICT (catalog_case_id, version) DO NOTHING;
    RETURN OLD;
END;
$$;

CREATE TRIGGER work_process_version_reservation
    BEFORE INSERT ON "PracticeCatalogEntry"
    FOR EACH ROW EXECUTE FUNCTION public.work_process_guard_version();

CREATE TRIGGER work_process_version_tombstone
    BEFORE DELETE ON "PracticeCatalogEntry"
    FOR EACH ROW EXECUTE FUNCTION public.work_process_reserve_deleted_version();