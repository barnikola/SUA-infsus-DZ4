export class LookupService {
  constructor(lookupRepository) {
    this.lookupRepository = lookupRepository;
  }

  kandidati() {
    return this.lookupRepository.kandidati();
  }

  instruktori() {
    return this.lookupRepository.instruktori();
  }

  vozila() {
    return this.lookupRepository.vozila();
  }
}
