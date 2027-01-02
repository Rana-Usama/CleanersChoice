/** Service types a cleaner can list (ids are stored on CleanerServices.type). */
export interface ServiceType {
  id: string;
  name: string;
  icon: string;
}

export const SERVICE_TYPES: ServiceType[] = [
  {id: '11', name: 'Window Cleaning', icon: 'window-open'},
  {id: '22', name: 'Chimney Cleaning', icon: 'fireplace'},
  {id: '33', name: 'Carpet Cleaning', icon: 'vacuum'},
  {id: '44', name: 'Residential Cleaning', icon: 'home'},
  {id: '55', name: 'Pressure Washing', icon: 'water-pump'},
  {id: '66', name: 'Car Washing', icon: 'car-wash'},
  {id: '77', name: 'Lawn Care', icon: 'leaf'},
  {id: '88', name: 'Others', icon: 'dots-horizontal'},
];

export const serviceTypeById = (id: unknown): ServiceType | undefined =>
  SERVICE_TYPES.find(item => item.id === String(id));
