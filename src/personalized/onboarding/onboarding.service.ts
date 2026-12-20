import { Injectable } from '@nestjs/common';
import { OnboardingRepository } from './onboarding.repository';
import { applyOnboarding } from './onboarding';

@Injectable()
export class OnboardingService {
  constructor(private readonly profiles: OnboardingRepository) {}
  get(id: string) {
    return this.profiles.read(id);
  }
  skip(id: string) {
    return this.profiles.skip(id);
  }
  patch(id: string, body: unknown) {
    return this.profiles.update(id, (current) =>
      applyOnboarding(current, body, new Date()),
    );
  }
}
