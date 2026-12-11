import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SessionGate } from '../../../packages/ui/src/session-gate';

@Component({
  selector: 'ife-console-root',
  imports: [SessionGate, RouterOutlet],
  template: '<ife-session><ng-template><router-outlet /></ng-template></ife-session>',
})
export class Shell {}
