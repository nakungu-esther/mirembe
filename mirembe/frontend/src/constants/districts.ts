/** Districts of Uganda, grouped by region, used for selection and filtering. */
export const DISTRICTS_BY_REGION: Record<string, string[]> = {
  Central: [
    'Buikwe', 'Bukomansimbi', 'Butambala', 'Buvuma', 'Gomba', 'Kalangala', 'Kalungu', 'Kampala', 'Kasanda', 'Kayunga', 'Kiboga',
    'Kyankwanzi', 'Kyotera', 'Luweero', 'Lwengo', 'Lyantonde', 'Masaka', 'Mityana', 'Mpigi', 'Mubende', 'Mukono', 'Nakaseke',
    'Nakasongola', 'Rakai', 'Sembabule', 'Wakiso',
  ],
  Eastern: [
    'Amuria', 'Budaka', 'Bududa', 'Bugiri', 'Bukedea', 'Bukwo', 'Bulambuli', 'Busia', 'Butaleja', 'Buyende', 'Iganga', 'Jinja',
    'Kaberamaido', 'Kaliro', 'Kamuli', 'Kapchorwa', 'Katakwi', 'Kibuku', 'Kumi', 'Luuka', 'Manafwa', 'Mayuge', 'Mbale', 'Namayingo',
    'Namutumba', 'Ngora', 'Pallisa', 'Serere', 'Sironko', 'Soroti', 'Tororo',
  ],
  Northern: [
    'Abim', 'Adjumani', 'Agago', 'Alebtong', 'Amolatar', 'Amudat', 'Amuru', 'Apac', 'Arua', 'Dokolo', 'Gulu', 'Kaabong', 'Kitgum',
    'Koboko', 'Kole', 'Kotido', 'Lamwo', 'Lira', 'Maracha', 'Moroto', 'Moyo', 'Nakapiripirit', 'Napak', 'Nebbi', 'Nwoya', 'Omoro',
    'Otuke', 'Oyam', 'Pader', 'Yumbe', 'Zombo',
  ],
  Western: [
    'Buhweju', 'Buliisa', 'Bundibugyo', 'Bushenyi', 'Hoima', 'Ibanda', 'Isingiro', 'Kabale', 'Kabarole', 'Kagadi', 'Kakumiro',
    'Kamwenge', 'Kanungu', 'Kasese', 'Kibaale', 'Kiruhura', 'Kiryandongo', 'Kisoro', 'Kyegegwa', 'Kyenjojo', 'Masindi', 'Mbarara',
    'Mitooma', 'Ntoroko', 'Ntungamo', 'Rubirizi', 'Rukungiri', 'Sheema',
  ],
};

export const DISTRICTS: string[] = Object.values(DISTRICTS_BY_REGION).flat().sort((a, b) => a.localeCompare(b));
