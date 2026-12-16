interface LocationFields {
  country?: string | null;
  province?: string | null;
  city?: string | null;
}

export function locationLabel(value: LocationFields, fallback: string) {
  const parts = [value.country, value.province, value.city].map(part => part?.trim())
    .filter(part => part && !/^(?:0|reserved|内网IP|局域网|保留地址)$/i.test(part));
  return [...new Set(parts)].join(' · ') || fallback;
}
