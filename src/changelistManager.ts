import * as vscode from 'vscode';
import * as path from 'path';
import { Changelist, ChangelistData, ChangelistFile } from './types';

export class ChangelistManager {
    private data: ChangelistData;
    private context: vscode.ExtensionContext;
    private workspaceRoot: string;
    private _onDidChangeChangelists = new vscode.EventEmitter<void>();
    public readonly onDidChangeChangelists = this._onDidChangeChangelists.event;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.workspaceRoot = vscode.workspace.rootPath || '';
        this.data = this.loadData();
    }

    private loadData(): ChangelistData {
        const stored = this.context.workspaceState.get<ChangelistData>('changelistData');
        if (stored) {
            // Convert date strings back to Date objects
            Object.values(stored.changelists).forEach(changelist => {
                changelist.created = new Date(changelist.created);
                changelist.modified = new Date(changelist.modified);
            });
            return stored;
        }

        // Initialize with default changelist
        const defaultId = 'default';
        const defaultChangelist: Changelist = {
            id: defaultId,
            name: 'Default',
            files: [],
            created: new Date(),
            modified: new Date()
        };

        return {
            changelists: { [defaultId]: defaultChangelist },
            defaultChangelist: defaultId
        };
    }

    private async saveData(): Promise<void> {
        await this.context.workspaceState.update('changelistData', this.data);
        this._onDidChangeChangelists.fire();
    }

    public getChangelists(): Changelist[] {
        return Object.values(this.data.changelists);
    }

    public getChangelist(id: string): Changelist | undefined {
        return this.data.changelists[id];
    }

    public getDefaultChangelist(): Changelist {
        return this.data.changelists[this.data.defaultChangelist];
    }

    public async createChangelist(name: string): Promise<string> {
        const id = this.generateId();
        const changelist: Changelist = {
            id,
            name,
            files: [],
            created: new Date(),
            modified: new Date()
        };

        this.data.changelists[id] = changelist;
        await this.saveData();
        return id;
    }

    public async deleteChangelist(id: string): Promise<void> {
        if (id === this.data.defaultChangelist) {
            throw new Error('Cannot delete default changelist');
        }

        const changelist = this.data.changelists[id];
        if (!changelist) {
            return;
        }

        // Move files to default changelist
        const defaultChangelist = this.getDefaultChangelist();
        defaultChangelist.files.push(...changelist.files);
        defaultChangelist.modified = new Date();

        delete this.data.changelists[id];
        await this.saveData();
    }

    public async renameChangelist(id: string, newName: string): Promise<void> {
        const changelist = this.data.changelists[id];
        if (!changelist) {
            return;
        }

        changelist.name = newName;
        changelist.modified = new Date();
        await this.saveData();
    }

    public async addFileToChangelist(changelistId: string, filePath: string): Promise<void> {
        const changelist = this.data.changelists[changelistId];
        if (!changelist) {
            return;
        }

        // Remove file from other changelists first
        await this.removeFileFromAllChangelists(filePath);

        // Add to target changelist
        if (!changelist.files.includes(filePath)) {
            changelist.files.push(filePath);
            changelist.modified = new Date();
            await this.saveData();
        }
    }

    public async removeFileFromChangelist(changelistId: string, filePath: string): Promise<void> {
        const changelist = this.data.changelists[changelistId];
        if (!changelist) {
            return;
        }

        const index = changelist.files.indexOf(filePath);
        if (index !== -1) {
            changelist.files.splice(index, 1);
            changelist.modified = new Date();
            await this.saveData();
        }
    }

    private async removeFileFromAllChangelists(filePath: string): Promise<void> {
        let changed = false;
        for (const changelist of Object.values(this.data.changelists)) {
            const index = changelist.files.indexOf(filePath);
            if (index !== -1) {
                changelist.files.splice(index, 1);
                changelist.modified = new Date();
                changed = true;
            }
        }

        if (changed) {
            await this.saveData();
        }
    }

    public getFileChangelist(filePath: string): Changelist | undefined {
        for (const changelist of Object.values(this.data.changelists)) {
            if (changelist.files.includes(filePath)) {
                return changelist;
            }
        }
        return undefined;
    }

    public getRelativePath(uri: vscode.Uri): string {
        return path.relative(this.workspaceRoot, uri.fsPath);
    }

    public getAbsolutePath(relativePath: string): string {
        return path.join(this.workspaceRoot, relativePath);
    }

    private generateId(): string {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    public async clearEmptyChangelists(): Promise<void> {
        let changed = false;
        for (const [id, changelist] of Object.entries(this.data.changelists)) {
            if (id !== this.data.defaultChangelist && changelist.files.length === 0) {
                delete this.data.changelists[id];
                changed = true;
            }
        }

        if (changed) {
            await this.saveData();
        }
    }
}